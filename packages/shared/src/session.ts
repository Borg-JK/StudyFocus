/**
 * The session engine. Pure functions over a World (the session plus every participant's wallet,
 * village and stats). The API loads a World in a Firestore transaction, calls one of these, and
 * writes everything back. Time always comes from the server clock (`world.nowMs`).
 */
import { SESSION } from './constants';
import type { ContentIndex } from './content';
import { earnedBetween, fixedPayout, modeMultiplier, rate } from './economy';
import {
  applyEffort,
  escrowEffort,
  releaseEscrow,
  rollbackSessionJobs,
  type LedgerDraft,
  type MemberWorld,
} from './jobs';
import { isoWeekOfDay, previousDay, studyDay } from './time';
import type {
  EndReason,
  MemberActivity,
  Session,
  SessionMember,
  SessionMode,
  SessionStatus,
  SessionType,
  Stats,
} from './types';

export interface World {
  session: Session;
  members: Record<string, MemberWorld>;
  nowMs: number;
  idx: ContentIndex;
  ledger: LedgerDraft[];
}

export class SessionError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function newMember(
  nowMs: number,
  plannedMinutes: number | null,
  ready = true,
): SessionMember {
  return {
    ready,
    activity: 'active',
    lastHeartbeatMs: nowMs,
    activeSeconds: 0,
    curveSeconds: 0,
    idleSeconds: 0,
    breakSeconds: 0,
    breakStartedMs: null,
    coins: 0,
    effort: 0,
    escrowEffort: {},
    violations: 0,
    endsAtMs: plannedMinutes ? nowMs + plannedMinutes * 60_000 : null,
    done: false,
    payout: 0,
  };
}

export interface NewSessionInput {
  id: string;
  hostUid: string;
  participants: string[];
  group: boolean;
  type: SessionType;
  mode: SessionMode;
  plannedMinutes: number | null;
  nowMs: number;
  idx: ContentIndex;
}

export function validatePlannedMinutes(
  type: SessionType,
  plannedMinutes: number | null | undefined,
): number | null {
  if (type === 'unlimited') return null;
  const t = Number(plannedMinutes);
  if (!Number.isInteger(t) || t < SESSION.minFixedMinutes || t > SESSION.maxFixedMinutes) {
    throw new SessionError(
      'bad_length',
      `A fixed session is ${SESSION.minFixedMinutes} to ${SESSION.maxFixedMinutes} minutes.`,
    );
  }
  return t;
}

/** A solo session starts right away. A group session starts in the lobby. */
export function createSession(input: NewSessionInput): Omit<Session, 'createdAt' | 'startedAt'> {
  const planned = validatePlannedMinutes(input.type, input.plannedMinutes);
  if (input.group && input.type !== 'fixed') {
    throw new SessionError('group_fixed', 'Group sessions are always fixed-length.');
  }
  const status: SessionStatus = input.group ? 'lobby' : 'active';
  const members: Record<string, SessionMember> = {};
  for (const uid of input.participants) {
    members[uid] = newMember(input.nowMs, planned, !input.group || uid === input.hostUid);
  }
  return {
    id: input.id,
    hostUid: input.hostUid,
    participants: input.participants,
    group: input.group,
    type: input.type,
    mode: input.mode,
    modeMultiplier: modeMultiplier(input.mode, input.idx.content.economy),
    plannedMinutes: planned,
    status,
    createdAtMs: input.nowMs,
    startedAtMs: input.group ? null : input.nowMs,
    endedAtMs: null,
    endReason: null,
    failedBy: null,
    members,
  };
}

/** Current earning rate (coins per active minute) for a member. */
export function memberRate(session: Session, member: SessionMember): number {
  return rate(member.curveSeconds / 60, session.modeMultiplier);
}

/** Expected payout of a fixed session if it completes. */
export function expectedPayout(session: Session): number {
  if (session.type !== 'fixed' || !session.plannedMinutes) return 0;
  return round2(fixedPayout(session.plannedMinutes, session.modeMultiplier, session.group));
}

function member(world: World, uid: string): SessionMember {
  const m = world.session.members[uid];
  if (!m) throw new SessionError('not_participant', "You're not in this session.");
  return m;
}

// ---- Stats --------------------------------------------------------------------

function pruneKeys(map: Record<string, number>, keep: number): Record<string, number> {
  const keys = Object.keys(map).sort();
  if (keys.length <= keep) return map;
  const out: Record<string, number> = {};
  for (const k of keys.slice(-keep)) out[k] = map[k]!;
  return out;
}

export function addStudyTime(stats: Stats, seconds: number, atMs: number, timezone: string): void {
  if (seconds <= 0) return;
  const day = studyDay(atMs, timezone);
  const week = isoWeekOfDay(day);
  const minutes = seconds / 60;
  stats.days = pruneKeys({ ...stats.days, [day]: round2((stats.days[day] ?? 0) + minutes) }, 120);
  stats.weeks = pruneKeys(
    { ...stats.weeks, [week]: round2((stats.weeks[week] ?? 0) + minutes) },
    60,
  );
  stats.totalMinutes = round2((stats.totalMinutes ?? 0) + minutes);
  if (stats.lastStudyDay !== day) {
    stats.streak = stats.lastStudyDay === previousDay(day) ? (stats.streak ?? 0) + 1 : 1;
    stats.lastStudyDay = day;
  }
  stats.updatedAtMs = atMs;
}

/** Current streak, which lapses if yesterday had no study. */
export function liveStreak(stats: Stats | null | undefined, today: string): number {
  if (!stats?.lastStudyDay) return 0;
  if (stats.lastStudyDay === today || stats.lastStudyDay === previousDay(today))
    return stats.streak;
  return 0;
}

// ---- Crediting ----------------------------------------------------------------

/**
 * Credits the time since the member's last accepted heartbeat, capped at 70 s, up to `endMs`.
 * Break time inside the window is paused; the rest counts as the reported activity.
 */
function creditWindow(world: World, uid: string, reported: MemberActivity, endMs: number): void {
  const { session, idx } = world;
  const m = member(world, uid);
  const mw = world.members[uid];
  if (!mw) return;
  if (m.done || endMs <= m.lastHeartbeatMs) {
    m.lastHeartbeatMs = Math.max(m.lastHeartbeatMs, endMs);
    return;
  }

  const b = endMs;
  const a = Math.max(m.lastHeartbeatMs, b - SESSION.maxCreditSeconds * 1000);

  let breakSec = 0;
  let breakEnded = false;
  if (m.breakStartedMs !== null) {
    const bs = m.breakStartedMs;
    const be = bs + SESSION.maxBreakSeconds * 1000;
    breakSec = Math.max(0, Math.min(b, be) - Math.max(a, bs)) / 1000;
    breakEnded = b >= be;
  }
  const restSec = Math.max(0, (b - a) / 1000 - breakSec);
  const restActivity: MemberActivity = reported === 'break' ? 'idle' : reported;

  let activeSec = restActivity === 'active' ? restSec : 0;
  const idleSec = restActivity === 'idle' ? restSec : 0;

  if (session.type === 'fixed' && session.plannedMinutes) {
    activeSec = Math.min(activeSec, Math.max(0, session.plannedMinutes * 60 - m.activeSeconds));
  }

  if (activeSec > 0) {
    const t0 = m.curveSeconds / 60;
    const earned = earnedBetween(
      t0,
      t0 + activeSec / 60,
      session.modeMultiplier,
      idx.content.economy.curve,
    );
    m.curveSeconds = round2(m.curveSeconds + activeSec);
    m.activeSeconds = round2(m.activeSeconds + activeSec);
    m.effort = round2(m.effort + earned);
    // Gathering counts study minutes; hobby activities count at their coin multiplier.
    const studyMinutes = (activeSec / 60) * session.modeMultiplier;
    addStudyTime(mw.stats, activeSec, b, mw.timezone);
    mw.wallet.counters.studyMinutes = round2(
      (mw.wallet.counters.studyMinutes ?? 0) + activeSec / 60,
    );

    if (session.type === 'unlimited') {
      const coins = round2(earned);
      m.coins = round2(m.coins + coins);
      mw.wallet.coins = round2(mw.wallet.coins + coins);
      world.ledger.push({
        uid,
        reason: 'session-earn',
        coins,
        items: {},
        balance: mw.wallet.coins,
        note: `${Math.round(activeSec)} s at ${rate(t0, session.modeMultiplier).toFixed(2)}/min`,
        sessionId: session.id,
      });
      applyEffort(mw, earned, idx, world.ledger, session.id, studyMinutes);
    } else {
      m.coins = round2(m.coins + earned);
      escrowEffort(m, mw, earned, idx, studyMinutes);
    }
  }

  m.idleSeconds = round2(m.idleSeconds + idleSec);
  m.breakSeconds = round2(m.breakSeconds + breakSec);
  if (session.type === 'fixed' && m.endsAtMs !== null) {
    m.endsAtMs = Math.round(m.endsAtMs + (idleSec + breakSec) * 1000);
  }
  if (breakEnded) m.breakStartedMs = null;
  m.activity = m.breakStartedMs !== null ? 'break' : restActivity;
  m.lastHeartbeatMs = b;

  if (
    session.type === 'fixed' &&
    session.plannedMinutes &&
    m.activeSeconds >= session.plannedMinutes * 60 - 0.5
  ) {
    m.done = true;
  }
}

// ---- Ending -------------------------------------------------------------------

function finish(
  world: World,
  status: 'completed' | 'ended' | 'failed' | 'cancelled',
  reason: EndReason,
  atMs: number,
  failedBy: string | null = null,
): void {
  const { session, idx } = world;
  session.status = status;
  session.endReason = reason;
  session.endedAtMs = atMs;
  session.failedBy = failedBy;

  for (const uid of session.participants) {
    const m = session.members[uid];
    const mw = world.members[uid];
    if (!m || !mw) continue;
    if (mw.wallet.activeSessionId === session.id) mw.wallet.activeSessionId = null;
    m.breakStartedMs = null;

    if (status === 'cancelled') continue;

    if (session.type === 'unlimited') {
      m.payout = m.coins;
      continue;
    }

    if (status === 'completed') {
      const payout = expectedPayout(session);
      m.payout = payout;
      mw.wallet.coins = round2(mw.wallet.coins + payout);
      mw.wallet.counters.fixedCompleted = (mw.wallet.counters.fixedCompleted ?? 0) + 1;
      world.ledger.push({
        uid,
        reason: 'session-payout',
        coins: payout,
        items: {},
        balance: mw.wallet.coins,
        note: `${session.plannedMinutes}-minute ${session.group ? 'group ' : ''}session finished`,
        sessionId: session.id,
      });
      releaseEscrow(m, mw, idx, world.ledger, session.id);
    } else {
      const held = m.coins;
      m.payout = 0;
      m.escrowEffort = {};
      const { destroyed, coinsLost } = rollbackSessionJobs(mw, session.id);
      const parts = [`Lost ${Math.floor(held)} held coins`];
      if (destroyed > 0)
        parts.push(
          `${destroyed} thing${destroyed === 1 ? '' : 's'} started during it removed (${Math.floor(coinsLost)} coins spent)`,
        );
      world.ledger.push({
        uid,
        reason: 'session-failed',
        coins: 0,
        items: {},
        balance: mw.wallet.coins,
        note: parts.join('; '),
        sessionId: session.id,
      });
    }
  }
}

/**
 * Applies everything that follows from the passage of time: lost heartbeats, the idle limit,
 * group lobbies timing out and fixed sessions reaching their end.
 */
export function settle(world: World): void {
  const { session, nowMs } = world;

  if (session.status === 'lobby') {
    if (nowMs - session.createdAtMs > SESSION.lobbyTimeoutMinutes * 60_000) {
      finish(world, 'cancelled', 'cancelled', nowMs);
    }
    return;
  }
  if (session.status !== 'active') return;

  for (const uid of session.participants) {
    const m = session.members[uid];
    if (!m || m.done) continue;
    if (nowMs - m.lastHeartbeatMs > SESSION.heartbeatLossSeconds * 1000) {
      if (session.type === 'unlimited') finish(world, 'ended', 'heartbeat-lost', m.lastHeartbeatMs);
      else
        finish(
          world,
          'failed',
          session.group ? 'group-member-failed' : 'heartbeat-lost',
          m.lastHeartbeatMs,
          uid,
        );
      return;
    }
    if (m.idleSeconds > SESSION.idleLimitSeconds) {
      if (session.type === 'unlimited') finish(world, 'ended', 'idle-limit', nowMs);
      else
        finish(world, 'failed', session.group ? 'group-member-failed' : 'idle-limit', nowMs, uid);
      return;
    }
  }

  if (session.type === 'fixed' && session.participants.every((uid) => session.members[uid]?.done)) {
    finish(world, 'completed', 'finished', nowMs);
  }
}

// ---- Events from the extension and the website ---------------------------------

function requireActive(world: World): void {
  if (world.session.status !== 'active') {
    throw new SessionError('not_active', 'This session is no longer running.');
  }
}

/** A heartbeat from the extension, once a minute. */
export function heartbeat(world: World, uid: string, reported: MemberActivity): void {
  settle(world);
  if (world.session.status !== 'active') return;
  creditWindow(world, uid, reported, world.nowMs);
  settle(world);
}

/**
 * An attempt to open a blocked site. Unlimited: the curve resets to the start, earned coins stay.
 * Fixed: the session fails (for everyone, in a group).
 */
export function violation(world: World, uid: string): 'reset' | 'failed' | 'ignored' {
  settle(world);
  if (world.session.status !== 'active') return 'ignored';
  const m = member(world, uid);
  if (m.done) return 'ignored';
  if (world.session.type === 'fixed') {
    finish(
      world,
      'failed',
      world.session.group ? 'group-member-failed' : 'violation',
      world.nowMs,
      uid,
    );
    return 'failed';
  }
  creditWindow(world, uid, m.activity === 'break' ? 'idle' : m.activity, world.nowMs);
  m.curveSeconds = 0;
  m.violations += 1;
  return 'reset';
}

export function startBreak(world: World, uid: string): void {
  settle(world);
  requireActive(world);
  const m = member(world, uid);
  if (m.done) throw new SessionError('done', "You've already finished. Waiting for the others.");
  if (m.breakStartedMs !== null) throw new SessionError('on_break', "You're already on a break.");
  creditWindow(world, uid, m.activity === 'break' ? 'active' : m.activity, world.nowMs);
  m.breakStartedMs = world.nowMs;
  m.activity = 'break';
}

/** Ends a break early (input detected or the user pressed Resume). */
export function endBreak(world: World, uid: string): void {
  settle(world);
  if (world.session.status !== 'active') return;
  const m = member(world, uid);
  if (m.breakStartedMs === null) return;
  creditWindow(world, uid, 'active', world.nowMs);
  m.breakStartedMs = null;
  m.activity = 'active';
}

/**
 * The user stops. Unlimited sessions end normally. Fixed sessions that haven't reached the end fail.
 */
export function stop(world: World, uid: string): void {
  settle(world);
  const { session } = world;
  if (session.status === 'lobby') {
    if (uid !== session.hostUid)
      throw new SessionError('not_host', 'Only the host can cancel the lobby.');
    finish(world, 'cancelled', 'cancelled', world.nowMs);
    return;
  }
  requireActive(world);
  const m = member(world, uid);
  if (session.type === 'unlimited') {
    creditWindow(world, uid, m.activity === 'break' ? 'idle' : m.activity, world.nowMs);
    finish(world, 'ended', 'stopped', world.nowMs);
    return;
  }
  if (m.done)
    throw new SessionError('done', "You've finished. The session ends when everyone has.");
  finish(world, 'failed', session.group ? 'group-member-failed' : 'quit-early', world.nowMs, uid);
}

/** Group lobby: a participant is ready. Starts the session when everyone is. */
export function setReady(world: World, uid: string, ready: boolean): void {
  settle(world);
  const { session, nowMs } = world;
  if (session.status !== 'lobby')
    throw new SessionError('not_lobby', 'This session has already started.');
  const m = member(world, uid);
  m.ready = ready;
  if (session.participants.every((p) => session.members[p]?.ready)) {
    session.status = 'active';
    session.startedAtMs = nowMs;
    for (const p of session.participants) {
      session.members[p] = { ...newMember(nowMs, session.plannedMinutes), ready: true };
    }
  }
}

/** Group lobby: someone leaves before it starts. The host leaving cancels it. */
export function leaveLobby(world: World, uid: string): void {
  settle(world);
  const { session } = world;
  if (session.status !== 'lobby')
    throw new SessionError('not_lobby', 'This session has already started.');
  if (uid === session.hostUid) {
    finish(world, 'cancelled', 'cancelled', world.nowMs);
    return;
  }
  session.participants = session.participants.filter((p) => p !== uid);
  delete session.members[uid];
  const mw = world.members[uid];
  if (mw && mw.wallet.activeSessionId === session.id) mw.wallet.activeSessionId = null;
  if (session.participants.length < 2) finish(world, 'cancelled', 'cancelled', world.nowMs);
}
