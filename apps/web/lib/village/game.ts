/**
 * The Phaser side of the village: ground, objects, the player, input and the place/path modes.
 * Loaded only in the browser (dynamic import), and driven from React through `VillageHandle`.
 * The scene never changes data itself: it reports taps and placements, React calls the API, and
 * the next Firestore snapshot comes back in through `setView`.
 */
import * as Phaser from 'phaser';
import {
  PLOT_SIZE,
  buyablePlots,
  generatePlot,
  jobProgress,
  ownsTile,
  parsePlotKey,
  placementProblem,
  plotKey,
  tileKey,
  type ContentIndex,
  type Job,
  type Placement,
  type Village,
  type VillageObject,
} from '@studyfocus/shared';
import {
  SPRITES,
  TILE,
  cropSprite,
  drawGrass,
  drawPath,
  drawPlayer,
  drawWater,
  makeCanvas,
  renderIcon,
  renderSprite,
  siteSprite,
  type SpriteDef,
} from './art';

export type Target =
  { kind: 'object'; id: string } | { kind: 'plot'; px: number; py: number } | null;

export type Mode =
  | { kind: 'explore' }
  | { kind: 'place'; spriteKey: string; shape: Placement; ignoreId?: string }
  | { kind: 'path'; on: boolean };

export interface ViewState {
  village: Village;
  /** Effort held for jobs in a running fixed session, shown as progress. */
  escrow: Record<string, number>;
  /** Visiting a friend: no buying or building. */
  readonly: boolean;
  idx: ContentIndex;
}

export interface GameEvents {
  onSelect: (target: Target) => void;
  onPlace: (x: number, y: number) => void;
  onPaint: (tiles: [number, number][]) => void;
  onCancelMode: () => void;
  onProblem: (message: string) => void;
}

export interface VillageHandle {
  setView: (view: ViewState) => void;
  setMode: (mode: Mode) => void;
  setSelected: (target: Target) => void;
  destroy: () => void;
}

const SPEED = 64; // px per second, 4 tiles
/** Paths are worth laying: you walk faster on them. */
export const PATH_SPEEDUP = 1.6;
const GROUND_LEVEL = new Set(['farm_plot', 'bridge']);
const WALKABLE_OBJECTS = new Set(['farm_plot', 'bridge']);
const TOP = 1_000_000;

type Dir = 'down' | 'up' | 'left' | 'right';
const DIRS: Record<Dir, [number, number]> = {
  down: [0, 1],
  up: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

interface Shown {
  img: Phaser.GameObjects.Image;
  key: string;
  built: boolean;
  crop?: Phaser.GameObjects.Image;
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function dialogOpen(): boolean {
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
}

class VillageScene extends Phaser.Scene {
  private view!: ViewState;
  private mode: Mode = { kind: 'explore' };
  private selected: Target = null;
  private ev: GameEvents;
  private reduced: boolean;

  private groundImg?: Phaser.GameObjects.Image;
  private groundSig = '';
  private groundSerial = 0;
  private boundsTiles = { x0: 0, y0: 0, x1: PLOT_SIZE, y1: PLOT_SIZE };
  private shown = new Map<string, Shown>();
  private signs: Phaser.GameObjects.Image[] = [];
  private bubbles: Phaser.GameObjects.Image[] = [];
  private bars!: Phaser.GameObjects.Graphics;
  private marks!: Phaser.GameObjects.Graphics;
  private occ = new Map<string, string>();
  private blocked = new Set<string>();
  private firstView = true;
  private created = false;

  private player!: Phaser.GameObjects.Sprite;
  private facing: Dir = 'down';
  private route: { x: number; y: number }[] = [];
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;

  private ghost?: Phaser.GameObjects.Image;
  private ghostTile: [number, number] | null = null;
  private painting: Map<string, [number, number]> | null = null;
  private downAt: { x: number; y: number } | null = null;

  constructor(ev: GameEvents, reduced: boolean, view: ViewState) {
    super('village');
    this.ev = ev;
    this.reduced = reduced;
    this.view = view;
  }

  create() {
    this.cameras.main.setBackgroundColor('#6a8c4e');
    this.makePlayerTexture();
    this.bars = this.add.graphics().setDepth(TOP);
    this.marks = this.add.graphics().setDepth(TOP - 1);
    this.player = this.add.sprite(0, 0, 'player', 'down0').setOrigin(0.5, 1);

    const kb = this.input.keyboard;
    if (kb) {
      const names = ['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'E', 'SPACE', 'ESC'];
      this.keys = Object.fromEntries(names.map((n) => [n, kb.addKey(n, false)]));
    }

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.scale.on('resize', () => this.fitCamera());

    this.created = true;
    this.applyView(this.view);
    this.applyMode(this.mode);
    this.spawnPlayer();
    this.fitCamera();
    this.cameras.main.startFollow(this.player, true, 0.2, 0.2);

    // End-to-end tests need screen positions of tiles. Only when running against the emulators.
    if (process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === '1') {
      (window as unknown as { __sfVillage?: unknown }).__sfVillage = {
        tileToClient: (tx: number, ty: number) => {
          const cam = this.cameras.main;
          const rect = this.game.canvas.getBoundingClientRect();
          return {
            x: rect.left + ((tx + 0.5) * TILE - cam.worldView.x) * cam.zoom,
            y: rect.top + ((ty + 0.5) * TILE - cam.worldView.y) * cam.zoom,
          };
        },
        playerTile: () => this.playerTile(),
        ready: true,
      };
    }
  }

  // ------------------------------------------------------------------------------------------
  // Public API

  applyView(view: ViewState) {
    this.view = view;
    if (!this.created) return;
    this.rebuildGround();
    this.syncObjects();
    this.drawOverlays();
    if (this.mode.kind === 'place') this.updateGhost();
    this.firstView = false;
  }

  applyMode(mode: Mode) {
    this.mode = mode;
    if (!this.created) return;
    this.ghost?.destroy();
    this.ghost = undefined;
    this.ghostTile = null;
    this.painting = null;
    if (mode.kind === 'place') {
      const def = SPRITES[mode.spriteKey];
      if (def) {
        const key = this.ensure(mode.spriteKey, def);
        this.ghost = this.add
          .image(0, 0, key)
          .setOrigin(0, 1)
          .setAlpha(0.75)
          .setDepth(TOP - 2);
        const [tx, ty] = this.facingTile();
        this.ghostTile = [tx, ty];
        this.updateGhost();
      }
    }
    this.drawOverlays();
  }

  applySelected(target: Target) {
    this.selected = target;
    if (!this.created) return;
    this.drawOverlays();
  }

  // ------------------------------------------------------------------------------------------
  // Textures

  private ensure(key: string, def: SpriteDef): string {
    if (!this.textures.exists(key)) this.textures.addCanvas(key, renderSprite(def));
    return key;
  }

  private ensureIcon(id: string): string {
    const key = `icon_${id}`;
    if (!this.textures.exists(key)) this.textures.addCanvas(key, renderIcon(id));
    return key;
  }

  private makePlayerTexture() {
    if (this.textures.exists('player')) return;
    const facings = ['down', 'up', 'side'] as const;
    const [canvas, ctx] = makeCanvas(16 * 3, 16 * 4);
    facings.forEach((f, row) => {
      for (let i = 0; i < 3; i++) drawPlayer(ctx, f, i, i * 16, row * 16);
    });
    for (let i = 0; i < 3; i++) drawPlayer(ctx, 'side', i, i * 16, 48, true);
    const tex = this.textures.addCanvas('player', canvas)!;
    const names = ['down', 'up', 'right', 'left'];
    names.forEach((n, row) => {
      for (let i = 0; i < 3; i++) tex.add(`${n}${i}`, 0, i * 16, row * 16, 16, 16);
    });
    for (const n of names) {
      this.anims.create({
        key: `walk-${n}`,
        frames: [0, 1, 0, 2].map((i) => ({ key: 'player', frame: `${n}${i}` })),
        frameRate: 8,
        repeat: -1,
      });
    }
  }

  // ------------------------------------------------------------------------------------------
  // Ground

  private rebuildGround() {
    const { village, readonly } = this.view;
    const buyable = readonly ? [] : buyablePlots(village);
    const sig = JSON.stringify([village.plots, village.terrain, buyable]);
    if (sig === this.groundSig) return;
    this.groundSig = sig;

    const plots = [...village.plots, ...buyable].map(parsePlotKey);
    const pxs = plots.map((p) => p[0]);
    const pys = plots.map((p) => p[1]);
    const x0 = (Math.min(...pxs) - 1) * PLOT_SIZE;
    const y0 = (Math.min(...pys) - 1) * PLOT_SIZE;
    const x1 = (Math.max(...pxs) + 2) * PLOT_SIZE;
    const y1 = (Math.max(...pys) + 2) * PLOT_SIZE;
    this.boundsTiles = { x0, y0, x1, y1 };

    const [canvas, ctx] = makeCanvas((x1 - x0) * TILE, (y1 - y0) * TILE);
    const buyableSet = new Set(buyable);
    const preview = new Map<string, ReturnType<typeof generatePlot>>();
    for (const key of buyable) {
      const [px, py] = parsePlotKey(key);
      preview.set(key, generatePlot(village.seed, px, py, false));
    }
    const terrainAt = (x: number, y: number) => {
      const key = plotKey(Math.floor(x / PLOT_SIZE), Math.floor(y / PLOT_SIZE));
      if (village.plots.includes(key)) return village.terrain[tileKey(x, y)] ?? 'grass';
      return preview.get(key)?.terrain[tileKey(x, y)] ?? 'grass';
    };

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const ox = (x - x0) * TILE;
        const oy = (y - y0) * TILE;
        const t = terrainAt(x, y);
        if (t === 'water')
          drawWater(ctx, ox, oy, x, y, (dx, dy) => terrainAt(x + dx, y + dy) !== 'water');
        else if (t === 'path')
          drawPath(ctx, ox, oy, x, y, (dx, dy) => terrainAt(x + dx, y + dy) === 'path');
        else drawGrass(ctx, ox, oy, x, y);
      }
    }

    // Land for sale: its nature, dimmed, behind a dashed border. Wild land beyond is darker.
    for (const [key, plot] of preview) {
      const [px, py] = parsePlotKey(key);
      for (const obj of [...plot.objects].sort((a, b) => a.y - b.y)) {
        const def = SPRITES[obj.type === 'tree' && hashId(obj.id) % 2 ? 'tree_b' : obj.type];
        if (!def) continue;
        const img = renderSprite(def);
        ctx.drawImage(img, (obj.x - x0) * TILE, (obj.y + 1 - y0) * TILE - img.height);
      }
      ctx.fillStyle = 'rgba(243, 238, 228, 0.28)';
      ctx.fillRect(
        (px * PLOT_SIZE - x0) * TILE,
        (py * PLOT_SIZE - y0) * TILE,
        PLOT_SIZE * TILE,
        PLOT_SIZE * TILE,
      );
    }
    for (let py = y0 / PLOT_SIZE; py < y1 / PLOT_SIZE; py++) {
      for (let px = x0 / PLOT_SIZE; px < x1 / PLOT_SIZE; px++) {
        const key = plotKey(px, py);
        if (village.plots.includes(key) || buyableSet.has(key)) continue;
        ctx.fillStyle = 'rgba(38, 56, 30, 0.42)';
        ctx.fillRect(
          (px * PLOT_SIZE - x0) * TILE,
          (py * PLOT_SIZE - y0) * TILE,
          PLOT_SIZE * TILE,
          PLOT_SIZE * TILE,
        );
      }
    }
    ctx.fillStyle = 'rgba(246, 236, 212, 0.85)';
    for (const key of buyable) {
      const [px, py] = parsePlotKey(key);
      const left = (px * PLOT_SIZE - x0) * TILE;
      const top = (py * PLOT_SIZE - y0) * TILE;
      const size = PLOT_SIZE * TILE;
      for (let i = 0; i < size; i += 6) {
        ctx.fillRect(left + i, top, 3, 1);
        ctx.fillRect(left + i, top + size - 1, 3, 1);
        ctx.fillRect(left, top + i, 1, 3);
        ctx.fillRect(left + size - 1, top + i, 1, 3);
      }
    }

    const key = `ground_${++this.groundSerial}`;
    this.textures.addCanvas(key, canvas);
    const old = this.groundImg;
    this.groundImg = this.add
      .image(x0 * TILE, y0 * TILE, key)
      .setOrigin(0, 0)
      .setDepth(-10);
    if (old) {
      const oldKey = old.texture.key;
      old.destroy();
      this.textures.remove(oldKey);
    }

    for (const s of this.signs) s.destroy();
    this.signs = buyable.map((k) => {
      const [px, py] = parsePlotKey(k);
      const key2 = this.ensure('sale_sign', SPRITES.sale_sign!);
      const x = (px * PLOT_SIZE + PLOT_SIZE / 2) * TILE;
      const y = (py * PLOT_SIZE + PLOT_SIZE / 2 + 1) * TILE;
      return this.add
        .image(x - 8, y, key2)
        .setOrigin(0, 1)
        .setDepth(y);
    });

    this.cameras.main.setBounds(x0 * TILE, y0 * TILE, (x1 - x0) * TILE, (y1 - y0) * TILE);
  }

  // ------------------------------------------------------------------------------------------
  // Objects

  private textureFor(obj: VillageObject): { key: string; def: SpriteDef } | null {
    const { idx } = this.view;
    if (obj.kind === 'nature') {
      const key = obj.type === 'tree' && hashId(obj.id) % 2 ? 'tree_b' : obj.type;
      const def = SPRITES[key];
      return def ? { key, def } : null;
    }
    if (obj.kind === 'building' && !obj.built) {
      const b = idx.buildings[obj.type];
      const w = b?.w ?? 1;
      const h = b?.h ?? 1;
      return { key: `site_${w}x${h}`, def: siteSprite(w, h) };
    }
    const def = SPRITES[obj.type];
    return def ? { key: obj.type, def } : null;
  }

  private cropStage(obj: VillageObject): { key: string; def: SpriteDef } | null {
    if (!obj.crop) return null;
    const job = this.view.village.jobs.find((j) => j.id === obj.crop!.jobId);
    const progress = obj.crop.ready ? 1 : job ? jobProgress(job, this.view.escrow) : 0;
    const stage = obj.crop.ready ? 2 : progress < 0.4 ? 0 : 1;
    const key = `crop_${obj.crop.cropId}_${stage}`;
    return { key, def: cropSprite(obj.crop.cropId, stage) };
  }

  private syncObjects() {
    const { village, idx } = this.view;
    const seen = new Set<string>();
    this.occ.clear();
    this.blocked.clear();

    for (const obj of village.objects) {
      seen.add(obj.id);
      const tex = this.textureFor(obj);
      if (!tex) continue;
      const key = this.ensure(tex.key, tex.def);
      const w = tex.def.w;
      const h = tex.def.h;
      const x = obj.x * TILE;
      const bottom = (obj.y + h) * TILE;
      let item = this.shown.get(obj.id);
      if (!item) {
        item = {
          img: this.add.image(x, bottom, key).setOrigin(0, 1),
          key,
          built: obj.built !== false,
        };
        this.shown.set(obj.id, item);
      } else if (item.key !== key) {
        item.img.setTexture(key);
        item.key = key;
      }
      item.img.setPosition(x, bottom).setDepth(GROUND_LEVEL.has(obj.type) ? -5 : bottom);

      const built = obj.built !== false;
      if (!item.built && built && !this.firstView) this.celebrate(item.img, w, h);
      item.built = built;

      const crop = this.cropStage(obj);
      if (crop) {
        const ck = this.ensure(crop.key, crop.def);
        if (!item.crop) item.crop = this.add.image(x, bottom, ck).setOrigin(0, 1);
        item.crop
          .setTexture(ck)
          .setPosition(x, bottom)
          .setDepth(bottom - 1);
      } else if (item.crop) {
        item.crop.destroy();
        item.crop = undefined;
      }

      const shape = obj.kind === 'building' ? idx.buildings[obj.type] : undefined;
      const fw = shape?.w ?? 1;
      const fh = shape?.h ?? 1;
      for (let dy = 0; dy < fh; dy++) {
        for (let dx = 0; dx < fw; dx++) {
          const k = tileKey(obj.x + dx, obj.y + dy);
          this.occ.set(k, obj.id);
          if (!WALKABLE_OBJECTS.has(obj.type)) this.blocked.add(k);
        }
      }
    }

    for (const [id, item] of this.shown) {
      if (seen.has(id)) continue;
      item.img.destroy();
      item.crop?.destroy();
      this.shown.delete(id);
    }
  }

  /** A finished build settles into place with a puff of dust. Rare, so it gets a moment. */
  private celebrate(img: Phaser.GameObjects.Image, w: number, h: number) {
    if (this.reduced) return;
    img.setScale(0.94);
    this.tweens.add({ targets: img, scale: 1, duration: 240, ease: 'Cubic.easeOut' });
    const cx = img.x + (w * TILE) / 2;
    const cy = img.y - 2;
    for (let i = 0; i < 8; i++) {
      const dot = this.add.rectangle(cx, cy, 2, 2, 0xe6d3a6).setDepth(TOP - 3);
      const angle = Math.PI + (i / 7) * Math.PI;
      const dist = 6 + w * 5 + (i % 3) * 2;
      this.tweens.add({
        targets: dot,
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist * 0.35 + h,
        alpha: 0,
        duration: 420,
        ease: 'Quad.easeOut',
        onComplete: () => dot.destroy(),
      });
    }
  }

  // ------------------------------------------------------------------------------------------
  // Overlays: job progress, ready bubbles, the facing highlight and the selection

  private objectBox(id: string) {
    const obj = this.view.village.objects.find((o) => o.id === id);
    if (!obj) return null;
    const b = obj.kind === 'building' ? this.view.idx.buildings[obj.type] : undefined;
    return { obj, x: obj.x * TILE, y: obj.y * TILE, w: (b?.w ?? 1) * TILE, h: (b?.h ?? 1) * TILE };
  }

  private drawOverlays() {
    const { village, idx, escrow } = this.view;
    this.bars.clear();
    for (const b of this.bubbles) b.destroy();
    this.bubbles = [];

    const jobsByObject = new Map<string, Job>();
    for (const job of village.jobs) if (job.objectId) jobsByObject.set(job.objectId, job);

    for (const obj of village.objects) {
      const box = this.objectBox(obj.id);
      if (!box) continue;
      const shown = this.shown.get(obj.id);
      const topY = shown ? shown.img.y - shown.img.height : box.y;
      const job = jobsByObject.get(obj.id);
      if (job && !(job.kind === 'crop' && obj.crop?.ready)) {
        const done = Math.min(1, job.effortDone / Math.max(1, job.effortRequired));
        const total = jobProgress(job, escrow);
        const width = Math.min(20, box.w - 2);
        const bx = box.x + (box.w - width) / 2;
        const by = Math.max(topY - 4, box.y - 30);
        this.bars.fillStyle(0x2b2a24, 0.75).fillRect(bx - 1, by - 1, width + 2, 4);
        this.bars.fillStyle(0xf6ecd4, 0.9).fillRect(bx, by, width, 2);
        this.bars.fillStyle(0xe2b23a, 1).fillRect(bx, by, Math.round(width * total), 2);
        this.bars.fillStyle(0x9ccf6a, 1).fillRect(bx, by, Math.round(width * done), 2);
      }
      let bubble: string | null = null;
      if (obj.crop?.ready)
        bubble = Object.keys(idx.crops[obj.crop.cropId]?.yields ?? {})[0] ?? null;
      const produces = idx.buildings[obj.type]?.produces;
      if (produces && (obj.stored ?? 0) > 0) bubble = produces.item;
      if (bubble) {
        const bx = box.x + box.w / 2;
        const by = topY - 3;
        this.bars.fillStyle(0x2b2a24, 0.9).fillRoundedRect(bx - 7, by - 15, 14, 14, 3);
        this.bars.fillStyle(0xf6ecd4, 1).fillRoundedRect(bx - 6, by - 14, 12, 12, 2);
        this.bubbles.push(
          this.add
            .image(bx, by - 8, this.ensureIcon(bubble))
            .setScale(0.625)
            .setDepth(TOP + 1),
        );
      }
    }
    this.drawMarks();
  }

  private drawMarks() {
    this.marks.clear();
    if (this.selected?.kind === 'object') {
      const box = this.objectBox(this.selected.id);
      if (box)
        this.marks
          .lineStyle(1, 0xe2b23a, 1)
          .strokeRect(box.x - 0.5, box.y - 0.5, box.w + 1, box.h + 1);
    } else if (this.selected?.kind === 'plot') {
      const size = PLOT_SIZE * TILE;
      this.marks
        .lineStyle(1, 0xe2b23a, 1)
        .strokeRect(
          this.selected.px * size + 0.5,
          this.selected.py * size + 0.5,
          size - 1,
          size - 1,
        );
    }
    if (this.mode.kind !== 'explore') return;
    const [fx, fy] = this.facingTile();
    const id = this.occ.get(tileKey(fx, fy));
    if (id && (this.selected?.kind !== 'object' || this.selected.id !== id)) {
      const box = this.objectBox(id);
      if (box)
        this.marks
          .lineStyle(1, 0xf6ecd4, 0.9)
          .strokeRect(box.x - 0.5, box.y - 0.5, box.w + 1, box.h + 1);
    }
  }

  // ------------------------------------------------------------------------------------------
  // Player and movement

  private walkable(tx: number, ty: number): boolean {
    if (!ownsTile(this.view.village, tx, ty)) return false;
    const k = tileKey(tx, ty);
    if (this.blocked.has(k)) return false;
    if (this.view.village.terrain[k] === 'water') {
      const id = this.occ.get(k);
      return Boolean(id && this.view.village.objects.find((o) => o.id === id)?.type === 'bridge');
    }
    return true;
  }

  private spawnPlayer() {
    const home = this.view.village.objects.find((o) => ['tent', 'hut', 'house'].includes(o.type));
    const b = home ? this.view.idx.buildings[home.type] : undefined;
    const start: [number, number] = home
      ? [home.x + Math.floor((b?.w ?? 1) / 2), home.y + (b?.h ?? 1)]
      : [Math.floor(PLOT_SIZE / 2), Math.floor(PLOT_SIZE / 2)];
    const spot = this.nearestWalkable(start[0], start[1]) ?? start;
    this.player.setPosition(spot[0] * TILE + 8, spot[1] * TILE + 13);
    this.player.setDepth(this.player.y);
  }

  private nearestWalkable(tx: number, ty: number): [number, number] | null {
    const seen = new Set<string>([tileKey(tx, ty)]);
    const queue: [number, number][] = [[tx, ty]];
    while (queue.length && seen.size < 4000) {
      const [x, y] = queue.shift()!;
      if (this.walkable(x, y)) return [x, y];
      for (const [dx, dy] of Object.values(DIRS)) {
        const k = tileKey(x + dx, y + dy);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push([x + dx, y + dy]);
      }
    }
    return null;
  }

  private playerTile(): [number, number] {
    return [Math.floor(this.player.x / TILE), Math.floor((this.player.y - 3) / TILE)];
  }

  private facingTile(): [number, number] {
    const [dx, dy] = DIRS[this.facing];
    return [
      Math.floor((this.player.x + dx * 10) / TILE),
      Math.floor((this.player.y - 3 + dy * 10) / TILE),
    ];
  }

  /** Shortest walk to any of `goals` (tile keys), or null. */
  private findRoute(goals: Set<string>): { x: number; y: number }[] | null {
    const [sx, sy] = this.playerTile();
    const startKey = tileKey(sx, sy);
    if (goals.has(startKey)) return [];
    const prev = new Map<string, string | null>([[startKey, null]]);
    const queue: [number, number][] = [[sx, sy]];
    let found: string | null = null;
    while (queue.length && prev.size < 12_000) {
      const [x, y] = queue.shift()!;
      for (const [dx, dy] of Object.values(DIRS)) {
        const nx = x + dx;
        const ny = y + dy;
        const k = tileKey(nx, ny);
        if (prev.has(k) || !this.walkable(nx, ny)) continue;
        prev.set(k, tileKey(x, y));
        if (goals.has(k)) {
          found = k;
          queue.length = 0;
          break;
        }
        queue.push([nx, ny]);
      }
    }
    if (!found) return null;
    const out: { x: number; y: number }[] = [];
    for (let k: string | null = found; k && k !== startKey; k = prev.get(k) ?? null) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      out.unshift({ x: x * TILE + 8, y: y * TILE + 13 });
    }
    return out;
  }

  private walkTo(tx: number, ty: number) {
    const route = this.findRoute(new Set([tileKey(tx, ty)]));
    if (route) this.route = route;
  }

  private walkNextTo(id: string) {
    const box = this.objectBox(id);
    if (!box) return;
    const goals = new Set<string>();
    const x0 = box.obj.x;
    const y0 = box.obj.y;
    const w = box.w / TILE;
    const h = box.h / TILE;
    for (let x = x0 - 1; x <= x0 + w; x++) {
      for (let y = y0 - 1; y <= y0 + h; y++) {
        const inside = x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
        if (!inside && this.walkable(x, y)) goals.add(tileKey(x, y));
      }
    }
    const route = this.findRoute(goals);
    if (!route) return;
    this.route = route;
    // Face the object when we arrive.
    const last = route[route.length - 1] ?? { x: this.player.x, y: this.player.y };
    const lx = Math.floor(last.x / TILE);
    const ly = Math.floor((last.y - 3) / TILE);
    this.arriveFacing = ly < y0 ? 'down' : ly >= y0 + h ? 'up' : lx < x0 ? 'right' : 'left';
  }

  private arriveFacing: Dir | null = null;

  private feetFree(x: number, y: number): boolean {
    const pts: [number, number][] = [
      [x - 3.5, y - 4],
      [x + 3.5, y - 4],
      [x - 3.5, y - 0.5],
      [x + 3.5, y - 0.5],
    ];
    return pts.every(([px, py]) => this.walkable(Math.floor(px / TILE), Math.floor(py / TILE)));
  }

  override update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs, 50) / 1000;
    const k = this.keys;
    const keyboardOk = k && !isTyping() && !dialogOpen();
    let vx = 0;
    let vy = 0;
    if (keyboardOk) {
      if (k.A!.isDown || k.LEFT!.isDown) vx -= 1;
      if (k.D!.isDown || k.RIGHT!.isDown) vx += 1;
      if (k.W!.isDown || k.UP!.isDown) vy -= 1;
      if (k.S!.isDown || k.DOWN!.isDown) vy += 1;
      if (vx || vy) {
        this.route = [];
        this.arriveFacing = null;
      }
    }

    if (!vx && !vy && this.route.length) {
      const next = this.route[0]!;
      const dx = next.x - this.player.x;
      const dy = next.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1.5) {
        this.player.setPosition(next.x, next.y);
        this.route.shift();
        if (!this.route.length && this.arriveFacing) {
          this.facing = this.arriveFacing;
          this.arriveFacing = null;
        }
      } else {
        vx = dx / dist;
        vy = dy / dist;
      }
    }

    const moving = vx !== 0 || vy !== 0;
    if (moving) {
      const len = Math.hypot(vx, vy);
      const [tx, ty] = this.playerTile();
      const onPath = this.view.village.terrain[`${tx},${ty}`] === 'path';
      const step = SPEED * (onPath ? PATH_SPEEDUP : 1) * dt;
      const mx = (vx / len) * step;
      const my = (vy / len) * step;
      if (this.feetFree(this.player.x + mx, this.player.y)) this.player.x += mx;
      if (this.feetFree(this.player.x, this.player.y + my)) this.player.y += my;
      this.facing =
        Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : vy > 0 ? 'down' : 'up';
      this.player.anims.play(`walk-${this.facing}`, true);
    } else {
      this.player.anims.stop();
      this.player.setFrame(`${this.facing}0`);
    }
    this.player.setDepth(this.player.y);

    if (keyboardOk) {
      const JustDown = Phaser.Input.Keyboard.JustDown;
      if (JustDown(k.ESC!)) {
        if (this.mode.kind !== 'explore') this.ev.onCancelMode();
        else this.ev.onSelect(null);
      }
      if (JustDown(k.E!) || JustDown(k.SPACE!)) this.interact();
    }

    this.drawMarks();
  }

  private interact() {
    if (this.mode.kind === 'place') {
      if (this.ghostTile) this.confirmPlace(this.ghostTile[0], this.ghostTile[1]);
      return;
    }
    if (this.mode.kind !== 'explore') return;
    const [fx, fy] = this.facingTile();
    const id = this.occ.get(tileKey(fx, fy));
    if (id) this.ev.onSelect({ kind: 'object', id });
  }

  // ------------------------------------------------------------------------------------------
  // Pointer

  private tileAt(p: Phaser.Input.Pointer): [number, number] {
    const pt = this.cameras.main.getWorldPoint(p.x, p.y);
    return [Math.floor(pt.x / TILE), Math.floor(pt.y / TILE)];
  }

  private placeOrigin(tx: number, ty: number): [number, number] {
    if (this.mode.kind !== 'place') return [tx, ty];
    const { w, h } = this.mode.shape;
    return [tx - Math.floor((w - 1) / 2), ty - Math.floor((h - 1) / 2)];
  }

  private onDown(p: Phaser.Input.Pointer) {
    this.downAt = { x: p.x, y: p.y };
    if (this.mode.kind === 'path') {
      this.painting = new Map();
      this.addPaint(p);
    }
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (this.mode.kind === 'place' && !p.wasTouch) {
      this.ghostTile = this.placeOrigin(...this.tileAt(p));
      this.updateGhost();
    }
    if (this.mode.kind === 'path' && this.painting && p.isDown) this.addPaint(p);
  }

  private addPaint(p: Phaser.Input.Pointer) {
    if (!this.painting) return;
    const [tx, ty] = this.tileAt(p);
    if (!ownsTile(this.view.village, tx, ty)) return;
    this.painting.set(tileKey(tx, ty), [tx, ty]);
    this.marks.fillStyle(0xe6d3a6, 0.6).fillRect(tx * TILE + 2, ty * TILE + 2, TILE - 4, TILE - 4);
  }

  private onUp(p: Phaser.Input.Pointer) {
    const moved = this.downAt ? Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) : 0;
    this.downAt = null;
    if (this.mode.kind === 'path') {
      const tiles = [...(this.painting?.values() ?? [])].slice(0, 64);
      this.painting = null;
      if (tiles.length) this.ev.onPaint(tiles);
      return;
    }
    if (moved > 8) return;
    const [tx, ty] = this.tileAt(p);

    if (this.mode.kind === 'place') {
      const [ox, oy] = this.placeOrigin(tx, ty);
      // On touch the first tap moves the ghost and the second, on the same spot, confirms.
      if (p.wasTouch && (!this.ghostTile || this.ghostTile[0] !== ox || this.ghostTile[1] !== oy)) {
        this.ghostTile = [ox, oy];
        this.updateGhost();
        return;
      }
      this.confirmPlace(ox, oy);
      return;
    }

    const id = this.occ.get(tileKey(tx, ty));
    if (id) {
      this.ev.onSelect({ kind: 'object', id });
      this.walkNextTo(id);
      return;
    }
    const [px, py] = [Math.floor(tx / PLOT_SIZE), Math.floor(ty / PLOT_SIZE)];
    if (!this.view.readonly && buyablePlots(this.view.village).includes(plotKey(px, py))) {
      this.ev.onSelect({ kind: 'plot', px, py });
      return;
    }
    this.ev.onSelect(null);
    if (this.walkable(tx, ty)) this.walkTo(tx, ty);
  }

  private problemAt(x: number, y: number): string | null {
    if (this.mode.kind !== 'place') return null;
    return placementProblem(
      this.view.village,
      this.mode.shape,
      x,
      y,
      this.view.idx,
      this.mode.ignoreId,
    );
  }

  private confirmPlace(x: number, y: number) {
    const problem = this.problemAt(x, y);
    if (problem) this.ev.onProblem(problem);
    else this.ev.onPlace(x, y);
  }

  private updateGhost() {
    if (!this.ghost || !this.ghostTile || this.mode.kind !== 'place') return;
    const [x, y] = this.ghostTile;
    const ok = !this.problemAt(x, y);
    this.ghost.setPosition(x * TILE, (y + this.mode.shape.h) * TILE);
    this.ghost.setTint(ok ? 0xffffff : 0xff8a7a);
    this.ghost.setAlpha(ok ? 0.8 : 0.6);
  }

  // ------------------------------------------------------------------------------------------

  fitCamera() {
    const { width, height } = this.scale;
    const zoom = Math.max(
      2,
      Math.min(5, Math.floor(Math.min(width / (TILE * 20), height / (TILE * 12)))),
    );
    this.cameras.main.setZoom(zoom);
  }
}

export function startVillage(
  parent: HTMLElement,
  view: ViewState,
  events: GameEvents,
  opts: { reducedMotion: boolean },
): VillageHandle {
  const scene = new VillageScene(events, opts.reducedMotion, view);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    pixelArt: true,
    backgroundColor: '#6a8c4e',
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    scene,
  });
  return {
    setView: (v) => scene.applyView(v),
    setMode: (m) => scene.applyMode(m),
    setSelected: (t) => scene.applySelected(t),
    destroy: () => game.destroy(true),
  };
}
