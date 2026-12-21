/**
 * All village art, drawn in code on a 16×16 grid: ground tiles, buildings, nature, crops,
 * decorations, item and tool icons, and the player. Canvas 2D only, so the Phaser scene and
 * the React UI (item icons) share one source. One pixel here is one art pixel; the camera and
 * CSS scale it up by whole numbers.
 */
import { mulberry32 } from '@studyfocus/shared';

export const TILE = 16;

type Ctx = CanvasRenderingContext2D;
type Pal = { hi: string; mid: string; lo: string; line: string };

export const COLORS = {
  ink: '#2b2a24',
  shadow: 'rgba(30, 39, 33, 0.2)',
  grass: ['#84b05b', '#82ae59', '#86b25d', '#83af5a'],
  grassBlade: '#668f45',
  grassLight: '#a3c877',
  flowers: ['#f4e6b8', '#e9a3a0', '#f2cf5b'],
  water: '#5f9fc2',
  waterHi: '#8fc3db',
  waterLo: '#4b86aa',
  foam: '#dceef0',
  bank: '#6f8f4a',
  path: '#d8c08e',
  pathLo: '#c4a774',
  pathHi: '#e6d3a6',
  soil: '#8c5d3c',
  soilLo: '#6e472e',
  soilHi: '#a5714b',
  wood: '#a8743f',
  woodHi: '#c48d52',
  woodLo: '#7d5430',
  woodLine: '#4e3420',
  plaster: '#efe3c8',
  plasterLo: '#d6c6a3',
  window: '#9fc6d6',
  windowHi: '#d9eef4',
  door: '#5c3a24',
  iron: '#9aa3a8',
  ironHi: '#cfd6d9',
  ironLo: '#6c757a',
  gold: '#e2b23a',
  goldLo: '#b5862a',
  orange: '#e07b39',
  orangeLo: '#b55a25',
  red: '#c4513f',
  cream: '#f6ecd4',
} as const;

const LEAF: Pal = { hi: '#86bd5c', mid: '#629b46', lo: '#457b36', line: '#2f5629' };
const BUSH: Pal = { hi: '#97c766', mid: '#73aa4f', lo: '#568d3f', line: '#36602c' };
const ROCK: Pal = { hi: '#cfccc0', mid: '#aba99e', lo: '#88877d', line: '#55554e' };
const ROOF_RED: Pal = { hi: '#d4795a', mid: '#b75a3f', lo: '#8f4130', line: '#5e2b21' };
const ROOF_THATCH: Pal = { hi: '#e6c470', mid: '#cba150', lo: '#a57d38', line: '#6e5124' };
const ROOF_SLATE: Pal = { hi: '#8399a5', mid: '#657c8c', lo: '#4c606e', line: '#323f49' };
const ROOF_MOSS: Pal = { hi: '#7ba566', mid: '#5c874c', lo: '#43693a', line: '#2c4627' };
const CANVAS_PAL: Pal = { hi: '#f1e6cc', mid: '#dccaa0', lo: '#bea77a', line: '#7c6a48' };
const PUMPKIN: Pal = { hi: '#f0a058', mid: '#e07b39', lo: '#b55a25', line: '#7a3a17' };
const STRAW: Pal = { hi: '#ecd082', mid: '#d4ae5c', lo: '#b08a42', line: '#6e5124' };

// ---------------------------------------------------------------------------------------------
// Primitives

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function px(ctx: Ctx, x: number, y: number, c: string) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, c: string) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function outlineRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  line: string,
) {
  rect(ctx, x, y, w, h, line);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
}

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string) {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    px(ctx, x, y, c);
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** A shaded, outlined ellipse lit from the top left. */
function blob(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: Pal,
  seed = 1,
  noise = 0.3,
) {
  const rnd = mulberry32(seed);
  const inside = (x: number, y: number) => {
    const nx = (x + 0.5 - cx) / rx;
    const ny = (y + 0.5 - cy) / ry;
    return nx * nx + ny * ny <= 1;
  };
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        px(ctx, x, y, pal.line);
        continue;
      }
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      const shade = -(nx * 0.55 + ny * 0.85) + (rnd() - 0.5) * noise;
      px(ctx, x, y, shade > 0.38 ? pal.hi : shade < -0.32 ? pal.lo : pal.mid);
    }
  }
}

/** Soft ground shadow under an object. */
function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny <= 1) px(ctx, x, y, COLORS.shadow);
    }
  }
}

/** Draws a character map: one string per row, `.` is transparent. */
function charMap(
  ctx: Ctx,
  rows: readonly string[],
  pal: Record<string, string>,
  ox = 0,
  oy = 0,
  flip = false,
) {
  const w = rows[0]?.length ?? 0;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]!];
      if (c) px(ctx, ox + (flip ? w - 1 - x : x), oy + y, c);
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Sprites

export interface SpriteDef {
  /** Footprint in tiles. */
  w: number;
  h: number;
  /** Pixels the art rises above the footprint. */
  over: number;
  draw: (ctx: Ctx, W: number, H: number) => void;
}

/** The ground footprint starts `over` pixels from the top of the sprite. */
function sprite(w: number, h: number, over: number, draw: SpriteDef['draw']): SpriteDef {
  return { w, h, over, draw };
}

function roof(ctx: Ctx, x: number, y: number, w: number, h: number, pal: Pal) {
  // A gabled roof seen from the front and above: a ridge band, shingle rows, a dark eave.
  rect(ctx, x, y, w, h, pal.line);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, pal.mid);
  rect(ctx, x + 1, y + 1, w - 2, 2, pal.hi);
  for (let row = y + 4; row < y + h - 2; row += 3) {
    rect(ctx, x + 1, row, w - 2, 1, pal.lo);
    for (let col = x + 2 + ((row / 3) % 2) * 2; col < x + w - 2; col += 4)
      px(ctx, col, row - 1, pal.lo);
  }
  rect(ctx, x + 1, y + h - 2, w - 2, 1, pal.lo);
}

type WallKind = 'plank' | 'plaster' | 'stone';

function wall(ctx: Ctx, x: number, y: number, w: number, h: number, kind: WallKind) {
  if (kind === 'plank') {
    outlineRect(ctx, x, y, w, h, COLORS.wood, COLORS.woodLine);
    for (let row = y + 3; row < y + h - 1; row += 3) rect(ctx, x + 1, row, w - 2, 1, COLORS.woodLo);
    for (let row = y + 1; row < y + h - 1; row += 6)
      px(ctx, x + 3 + (row % 5), row + 1, COLORS.woodHi);
  } else if (kind === 'plaster') {
    outlineRect(ctx, x, y, w, h, COLORS.plaster, COLORS.woodLine);
    rect(ctx, x + 1, y + 1, w - 2, 1, COLORS.plasterLo);
    rect(ctx, x + 1, y + 1, 2, h - 2, COLORS.woodLo);
    rect(ctx, x + w - 3, y + 1, 2, h - 2, COLORS.woodLo);
  } else {
    outlineRect(ctx, x, y, w, h, ROCK.mid, ROCK.line);
    for (let row = y + 1; row < y + h - 1; row += 3) {
      rect(ctx, x + 1, row + 2, w - 2, 1, ROCK.lo);
      for (let col = x + 1 + ((row - y) % 2 ? 2 : 0); col < x + w - 1; col += 5)
        px(ctx, col, row, ROCK.lo);
      px(ctx, x + 2 + ((row * 7) % (w - 4)), row + 1, ROCK.hi);
    }
  }
}

function door(ctx: Ctx, x: number, y: number, w = 5, h = 7) {
  outlineRect(ctx, x, y, w, h, COLORS.door, COLORS.woodLine);
  rect(ctx, x + 1, y + 1, w - 2, 1, COLORS.woodLo);
  px(ctx, x + w - 2, y + Math.floor(h / 2) + 1, COLORS.gold);
}

function windowAt(ctx: Ctx, x: number, y: number) {
  outlineRect(ctx, x, y, 5, 5, COLORS.window, COLORS.woodLine);
  px(ctx, x + 1, y + 1, COLORS.windowHi);
  rect(ctx, x + 2, y + 1, 1, 3, COLORS.woodLine);
}

function chimney(ctx: Ctx, x: number, y: number) {
  outlineRect(ctx, x, y, 4, 6, ROCK.mid, ROCK.line);
  rect(ctx, x + 1, y + 1, 2, 1, ROCK.lo);
}

interface HouseOpts {
  wall: WallKind;
  roof: Pal;
  windows: number;
  chimney?: boolean;
  wideDoor?: boolean;
}

/** A 2×2 building: walls on the lower half of the footprint, roof above, rising `over` px. */
function house(ctx: Ctx, W: number, H: number, o: HouseOpts) {
  shadow(ctx, W / 2, H - 3, W / 2 - 1, 3);
  const wallH = 15;
  const wallTop = H - wallH - 1;
  wall(ctx, 2, wallTop, W - 4, wallH, o.wall);
  if (o.chimney) chimney(ctx, W - 10, 2);
  roof(ctx, 0, 5, W, wallTop - 3, o.roof);
  const doorW = o.wideDoor ? 8 : 5;
  const doorX = Math.floor(W / 2 - doorW / 2);
  door(ctx, doorX, H - 9, doorW, 8);
  if (o.wideDoor) {
    line(ctx, doorX + 1, H - 8, doorX + doorW - 2, H - 3, COLORS.woodLo);
    line(ctx, doorX + doorW - 2, H - 8, doorX + 1, H - 3, COLORS.woodLo);
  }
  if (o.windows >= 1) windowAt(ctx, 5, wallTop + 4);
  if (o.windows >= 2) windowAt(ctx, W - 10, wallTop + 4);
}

function tree(ctx: Ctx, W: number, H: number, seed: number) {
  shadow(ctx, 8, H - 2.5, 6, 2.5);
  rect(ctx, 6, H - 9, 4, 7, COLORS.woodLo);
  rect(ctx, 7, H - 9, 1, 6, COLORS.wood);
  rect(ctx, 5, H - 3, 6, 1, COLORS.woodLo);
  blob(ctx, 8, H - 16, 7.5, 7.5, LEAF, seed);
  blob(ctx, 8.5, H - 21, 5, 4.5, LEAF, seed + 7);
}

function rock(ctx: Ctx, H: number, ore: boolean, seed: number) {
  shadow(ctx, 8, H - 3, 7, 2.5);
  blob(ctx, 8, H - 6.5, 6.5, 5, ROCK, seed);
  blob(ctx, 5.5, H - 8.5, 3.5, 3, ROCK, seed + 3);
  line(ctx, 9, H - 9, 11, H - 6, ROCK.lo);
  if (ore) {
    for (const [x, y] of [
      [6, H - 6],
      [10, H - 8],
      [8, H - 4],
      [4, H - 9],
    ] as const) {
      px(ctx, x, y, COLORS.orange);
      px(ctx, x + 1, y, COLORS.orangeLo);
    }
  }
}

function bush(ctx: Ctx, H: number, seed: number) {
  shadow(ctx, 8, H - 2.5, 7, 2.5);
  blob(ctx, 5.5, H - 6, 4.5, 4, BUSH, seed);
  blob(ctx, 10.5, H - 6, 4.5, 4, BUSH, seed + 1);
  blob(ctx, 8, H - 8.5, 4.5, 4, BUSH, seed + 2);
  for (const [x, y] of [
    [5, H - 7],
    [10, H - 9],
    [11, H - 5],
  ] as const)
    px(ctx, x, y, COLORS.red);
}

function farmSoil(ctx: Ctx) {
  // Tilled soil, flush with the ground: furrows with a lighter ridge, rounded corners.
  rect(ctx, 1, 1, 14, 14, COLORS.soil);
  for (const [x, y] of [
    [1, 1],
    [14, 1],
    [1, 14],
    [14, 14],
  ] as const)
    px(ctx, x, y, COLORS.grass[1]);
  for (let y = 3; y < 15; y += 3) {
    rect(ctx, 2, y, 12, 1, COLORS.soilLo);
    rect(ctx, 2, y - 1, 12, 1, COLORS.soilHi);
  }
  rect(ctx, 2, 14, 12, 1, COLORS.soilLo);
}

/** Construction site for a footprint: dirt, scaffold poles and a stack of planks. */
function site(ctx: Ctx, W: number, H: number) {
  const top = H - Math.min(H, W);
  // Cleared dirt with a dithered edge.
  rect(ctx, 2, top + 2, W - 4, H - top - 4, COLORS.path);
  for (let x = 2; x < W - 2; x += 2) {
    px(ctx, x, top + 2, COLORS.pathHi);
    px(ctx, x + 1, H - 3, COLORS.pathLo);
  }
  for (let y = top + 2; y < H - 2; y += 2) {
    px(ctx, 2, y, COLORS.pathHi);
    px(ctx, W - 3, y + 1, COLORS.pathLo);
  }
  // Scaffold: posts, a crossbeam and a brace.
  const poleTop = Math.max(1, top - 2);
  for (const x of [3, W - 5]) {
    rect(ctx, x, poleTop, 2, H - poleTop - 3, COLORS.woodLine);
    rect(ctx, x, poleTop, 1, H - poleTop - 3, COLORS.wood);
  }
  rect(ctx, 3, poleTop + 4, W - 6, 2, COLORS.woodLine);
  rect(ctx, 3, poleTop + 4, W - 6, 1, COLORS.woodHi);
  line(ctx, 5, poleTop + 6, W - 6, H - 5, COLORS.woodLo);
  // A small stack of planks and a stone.
  for (let i = 0; i < 2; i++)
    outlineRect(ctx, 5, H - 7 - i * 2, 8, 3, COLORS.woodHi, COLORS.woodLine);
  blob(ctx, W - 8, H - 5, 2.5, 2, ROCK, 3, 0);
}

function crop(ctx: Ctx, cropId: string, stage: 0 | 1 | 2) {
  const green = BUSH.mid;
  const greenLo = BUSH.lo;
  for (let row = 0; row < 3; row++) {
    const y = 5 + row * 4;
    for (let col = 0; col < 3; col++) {
      const x = 3 + col * 4;
      if (stage === 0) {
        px(ctx, x + 1, y, green);
        px(ctx, x, y - 1, BUSH.hi);
        px(ctx, x + 2, y - 1, green);
      } else if (stage === 1) {
        line(ctx, x + 1, y, x + 1, y - 3, greenLo);
        px(ctx, x, y - 2, green);
        px(ctx, x + 2, y - 3, BUSH.hi);
        px(ctx, x + 2, y - 1, green);
      } else if (cropId === 'wheat') {
        line(ctx, x + 1, y, x + 1, y - 5, COLORS.goldLo);
        rect(ctx, x, y - 7, 3, 3, COLORS.gold);
        px(ctx, x + 1, y - 8, COLORS.gold);
        px(ctx, x + 2, y - 6, '#f3d77d');
      } else if (cropId === 'carrot') {
        px(ctx, x + 1, y, COLORS.orange);
        px(ctx, x + 2, y, COLORS.orangeLo);
        line(ctx, x + 1, y - 1, x, y - 4, green);
        line(ctx, x + 2, y - 1, x + 3, y - 4, greenLo);
        px(ctx, x + 1, y - 3, BUSH.hi);
      }
    }
  }
  if (stage === 2 && cropId === 'pumpkin') {
    for (const [x, y] of [
      [5, 7],
      [11, 9],
      [6, 13],
    ] as const) {
      blob(ctx, x, y, 3.5, 2.8, PUMPKIN, x * y);
      px(ctx, x, y - 3, BUSH.lo);
    }
  }
}

// Player: 16×16 frames. o outline, h hair, s skin, e eye, c shirt, b belt, p trousers, f boots.
const PLAYER_PAL: Record<string, string> = {
  o: '#2b2a24',
  h: '#5a3b28',
  s: '#f0c7a0',
  e: '#2b2a24',
  c: '#4f7d52',
  b: '#6b4228',
  p: '#4a5a6e',
  f: '#3b2f2a',
};

const HEAD_DOWN = [
  '................',
  '......ooooo.....',
  '.....ohhhhho....',
  '....ohhhhhhho...',
  '....ohhhhhhho...',
  '....ohsesesho...',
  '....ohsssssho...',
  '.....ossssso....',
];
const HEAD_UP = [
  '................',
  '......ooooo.....',
  '.....ohhhhho....',
  '....ohhhhhhho...',
  '....ohhhhhhho...',
  '....ohhhhhhho...',
  '....ohhhhhhho...',
  '.....ohhhhho....',
];
const BODY_FRONT = ['....occccccco...', '...oscccccccso..', '...oscccccccso..', '....obbbbbbbo...'];
const LEGS_FRONT = [
  ['....opppopppo...', '....opppopppo...', '....offoooffo...'],
  ['....opppopppo...', '....offoopppo...', '.........offo...'],
  ['....opppopppo...', '....opppooffo...', '....offo........'],
];
const SIDE = [
  '................',
  '......ooooo.....',
  '.....ohhhhho....',
  '....ohhhhhhho...',
  '....ohhhhhsso...',
  '....ohhhhsseo...',
  '....ohhhsssso...',
  '.....ossssso....',
  '.....occcccco...',
  '.....occcscco...',
  '.....occcscco...',
  '.....obbbbbbo...',
  '.....oppppppo...',
];
const LEGS_SIDE = [
  ['.....opppoppo...', '.....offo.offo..'],
  ['......oppppo....', '......offffo....'],
];

export type Facing = 'down' | 'up' | 'side';

export const PLAYER_FRAMES: Record<Facing, string[][]> = {
  down: LEGS_FRONT.map((legs) => [...HEAD_DOWN, ...BODY_FRONT, ...legs, '................']),
  up: LEGS_FRONT.map((legs) => [...HEAD_UP, ...BODY_FRONT, ...legs, '................']),
  side: [LEGS_SIDE[0]!, LEGS_SIDE[1]!, LEGS_SIDE[0]!].map((legs) => [
    ...SIDE,
    ...legs,
    '................',
  ]),
};

export function drawPlayer(ctx: Ctx, facing: Facing, frame: number, ox = 0, oy = 0, flip = false) {
  shadow(ctx, ox + 8, oy + 15, 4.5, 1.5);
  charMap(ctx, PLAYER_FRAMES[facing][frame % 3]!, PLAYER_PAL, ox, oy, flip);
}

/** World objects by type. Buildings, nature, decorations and crop overlays. */
export const SPRITES: Record<string, SpriteDef> = {
  tree: sprite(1, 1, 14, (c, _w, H) => tree(c, 16, H, 11)),
  tree_b: sprite(1, 1, 14, (c, _w, H) => tree(c, 16, H, 29)),
  rock: sprite(1, 1, 0, (c, _w, H) => rock(c, H, false, 5)),
  ore_rock: sprite(1, 1, 0, (c, _w, H) => rock(c, H, true, 8)),
  bush: sprite(1, 1, 0, (c, _w, H) => bush(c, H, 3)),

  tent: sprite(1, 1, 6, (c, W, H) => {
    shadow(c, W / 2, H - 2.5, 7, 2.5);
    for (let y = 2; y < H - 1; y++) {
      const half = Math.round(((y - 2) / (H - 3)) * 7);
      for (let x = 8 - half; x < 8 + half; x++) {
        const edge = x === 8 - half || x === 8 + half - 1 || y === H - 2;
        px(c, x, y, edge ? CANVAS_PAL.line : x < 8 ? CANVAS_PAL.hi : CANVAS_PAL.mid);
      }
    }
    for (let y = H - 9; y < H - 2; y++) {
      const half = Math.round(((y - (H - 9)) / 7) * 3);
      for (let x = 8 - half; x < 8 + half; x++) px(c, x, y, COLORS.door);
    }
    line(c, 8, 1, 8, 3, COLORS.woodLo);
  }),
  hut: sprite(2, 2, 8, (c, W, H) =>
    house(c, W, H, { wall: 'plank', roof: ROOF_THATCH, windows: 1 }),
  ),
  house: sprite(2, 2, 10, (c, W, H) =>
    house(c, W, H, { wall: 'plaster', roof: ROOF_RED, windows: 2, chimney: true }),
  ),
  workshop: sprite(2, 2, 8, (c, W, H) => {
    house(c, W, H, { wall: 'plank', roof: ROOF_SLATE, windows: 1, chimney: true, wideDoor: true });
    outlineRect(c, W - 9, H - 6, 6, 3, COLORS.iron, COLORS.ironLo);
    rect(c, W - 8, H - 3, 2, 2, COLORS.ironLo);
  }),
  sawmill: sprite(2, 2, 8, (c, W, H) => {
    house(c, W, H, { wall: 'plank', roof: ROOF_MOSS, windows: 0, wideDoor: true });
    blob(
      c,
      7,
      H - 9,
      4.5,
      4.5,
      { hi: COLORS.ironHi, mid: COLORS.iron, lo: COLORS.ironLo, line: '#4a5256' },
      4,
      0,
    );
    px(c, 7, H - 9, COLORS.ink);
    for (let i = 0; i < 3; i++) {
      outlineRect(c, W - 11, H - 4 - i * 3, 9, 3, COLORS.wood, COLORS.woodLine);
      px(c, W - 10, H - 3 - i * 3, COLORS.woodHi);
    }
  }),
  storehouse: sprite(2, 2, 8, (c, W, H) =>
    house(c, W, H, { wall: 'stone', roof: ROOF_RED, windows: 0, wideDoor: true }),
  ),
  market_stall: sprite(2, 1, 12, (c, W, H) => {
    shadow(c, W / 2, H - 2.5, W / 2 - 2, 2.5);
    for (const x of [3, W - 5]) rect(c, x, 6, 2, H - 7, COLORS.woodLo);
    outlineRect(c, 2, H - 9, W - 4, 7, COLORS.wood, COLORS.woodLine);
    rect(c, 3, H - 8, W - 6, 1, COLORS.woodHi);
    for (let x = 1; x < W - 1; x++) {
      const stripe = Math.floor((x - 1) / 4) % 2 === 0 ? COLORS.red : COLORS.cream;
      rect(c, x, 2, 1, 6, stripe);
      px(c, x, 8 + (x % 4 === 0 ? 1 : 0), stripe);
    }
    rect(c, 1, 1, W - 2, 1, ROOF_RED.line);
    const goods = [COLORS.orange, COLORS.gold, BUSH.mid, COLORS.red, COLORS.orange];
    goods.forEach((g, i) => {
      rect(c, 6 + i * 5, H - 11, 3, 2, g);
    });
  }),
  well: sprite(1, 1, 10, (c, W, H) => {
    shadow(c, 8, H - 2.5, 7, 2.5);
    for (const x of [2, 12]) rect(c, x, 4, 2, H - 8, COLORS.woodLo);
    roof(c, 0, 1, W, 6, ROOF_RED);
    blob(c, 8, H - 5, 6.5, 4, ROCK, 9, 0.2);
    blob(
      c,
      8,
      H - 6,
      3.5,
      1.8,
      { hi: COLORS.waterLo, mid: COLORS.waterLo, lo: '#3a6d8c', line: ROCK.line },
      1,
      0,
    );
    line(c, 8, 7, 8, H - 8, COLORS.woodLine);
  }),
  bridge: sprite(1, 1, 0, (c) => {
    rect(c, 0, 3, 16, 10, COLORS.woodLine);
    for (let x = 0; x < 16; x += 4) {
      rect(c, x, 3, 3, 10, COLORS.woodHi);
      rect(c, x, 3, 3, 1, '#d9a86a');
      px(c, x + 1, 6 + (x % 3), COLORS.wood);
    }
    for (const y of [1, 13]) {
      rect(c, 0, y, 16, 2, COLORS.woodLo);
      rect(c, 0, y, 16, 1, COLORS.wood);
    }
  }),
  quarry: sprite(2, 2, 10, (c, W, H) => {
    shadow(c, W / 2, H - 4, W / 2 - 1, 4);
    blob(
      c,
      W / 2,
      H - 10,
      14,
      9,
      { hi: ROCK.mid, mid: ROCK.lo, lo: '#6d6c63', line: ROCK.line },
      2,
      0.1,
    );
    blob(
      c,
      W / 2,
      H - 11,
      9,
      5.5,
      { hi: ROCK.lo, mid: '#6d6c63', lo: '#5a5952', line: ROCK.line },
      3,
      0.1,
    );
    blob(
      c,
      W / 2,
      H - 12,
      4.5,
      2.5,
      { hi: '#5a5952', mid: '#4b4a44', lo: '#4b4a44', line: ROCK.line },
      4,
      0,
    );
    line(c, 4, H - 4, 9, 2, COLORS.woodLo);
    line(c, 5, H - 4, 10, 2, COLORS.wood);
    line(c, 9, 2, 20, 4, COLORS.woodLo);
    line(c, 19, 4, 19, H - 15, COLORS.woodLine);
    blob(c, W - 6, H - 4, 3.5, 2.5, ROCK, 6);
  }),
  beehive: sprite(1, 1, 6, (c, W, H) => {
    shadow(c, 8, H - 2.5, 6, 2);
    rect(c, 3, H - 5, 10, 2, COLORS.woodLo);
    rect(c, 4, H - 3, 2, 2, COLORS.woodLine);
    rect(c, 10, H - 3, 2, 2, COLORS.woodLine);
    blob(c, 8, H - 11, 5.5, 6.5, STRAW, 5, 0.1);
    for (let y = H - 15; y < H - 6; y += 3) rect(c, 4, y, 8, 1, STRAW.lo);
    rect(c, 7, H - 8, 2, 2, COLORS.ink);
    px(c, W - 2, 3, COLORS.gold);
    px(c, W - 3, 3, COLORS.ink);
  }),
  farm_plot: sprite(1, 1, 0, (c) => farmSoil(c)),

  fence: sprite(1, 1, 4, (c, _W, H) => {
    for (const x of [1, 13]) {
      outlineRect(c, x, 1, 3, H - 2, COLORS.wood, COLORS.woodLine);
    }
    for (const y of [6, 12]) outlineRect(c, 0, y, 16, 3, COLORS.woodHi, COLORS.woodLine);
  }),
  lamp_post: sprite(1, 1, 12, (c, _W, H) => {
    shadow(c, 8, H - 2, 4, 1.5);
    rect(c, 7, 6, 2, H - 8, COLORS.ironLo);
    rect(c, 6, H - 3, 4, 2, COLORS.ironLo);
    outlineRect(c, 5, 1, 6, 6, COLORS.gold, '#4a5256');
    rect(c, 6, 2, 2, 2, '#f7e3a1');
  }),
  flower_pot: sprite(1, 1, 2, (c, _W, H) => {
    shadow(c, 8, H - 2, 5, 1.5);
    outlineRect(c, 4, H - 8, 8, 7, '#c06a46', '#7a3a24');
    rect(c, 5, H - 7, 6, 1, '#d98a63');
    blob(c, 8, H - 11, 4.5, 3.5, BUSH, 4);
    for (const [x, y, col] of [
      [6, H - 13, COLORS.red],
      [10, H - 12, COLORS.gold],
      [8, H - 14, '#f4e6b8'],
    ] as const)
      px(c, x, y, col);
  }),
  bench: sprite(1, 1, 2, (c, _W, H) => {
    shadow(c, 8, H - 2, 7, 1.5);
    outlineRect(c, 1, 2, 14, 5, COLORS.wood, COLORS.woodLine);
    rect(c, 2, 4, 12, 1, COLORS.woodLo);
    outlineRect(c, 0, 8, 16, 4, COLORS.woodHi, COLORS.woodLine);
    rect(c, 2, 12, 2, 3, COLORS.woodLine);
    rect(c, 12, 12, 2, 3, COLORS.woodLine);
  }),
  sale_sign: sprite(1, 1, 4, (c, _W, H) => {
    shadow(c, 8, H - 2, 4, 1.5);
    rect(c, 7, 8, 2, H - 9, COLORS.woodLo);
    outlineRect(c, 1, 2, 14, 8, COLORS.woodHi, COLORS.woodLine);
    blob(
      c,
      8,
      6,
      2.6,
      2.6,
      { hi: '#f6e7b0', mid: COLORS.gold, lo: COLORS.goldLo, line: '#8a6420' },
      1,
      0,
    );
  }),
};

export function siteSprite(w: number, h: number): SpriteDef {
  return sprite(w, h, 6, (c, W, H) => site(c, W, H));
}

export function cropSprite(cropId: string, stage: 0 | 1 | 2): SpriteDef {
  return sprite(1, 1, 4, (c) => crop(c, cropId, stage));
}

export function renderSprite(def: SpriteDef): HTMLCanvasElement {
  const W = def.w * TILE;
  const H = def.h * TILE + def.over;
  const [canvas, ctx] = makeCanvas(W, H);
  def.draw(ctx, W, H);
  return canvas;
}

// ---------------------------------------------------------------------------------------------
// Icons for items and tools (16×16)

function icon(draw: (c: Ctx) => void) {
  return draw;
}

const seedPouch = (dot: string) =>
  icon((c) => {
    blob(c, 8, 10, 5.5, 4.5, CANVAS_PAL, 3, 0.1);
    rect(c, 6, 4, 4, 3, CANVAS_PAL.mid);
    rect(c, 5, 6, 6, 1, COLORS.woodLine);
    for (const [x, y] of [
      [6, 10],
      [9, 9],
      [8, 12],
      [10, 11],
    ] as const)
      px(c, x, y, dot);
  });

const ICONS: Record<string, (c: Ctx) => void> = {
  wood: (c) => {
    for (const [y, x] of [
      [9, 2],
      [5, 4],
    ] as const) {
      outlineRect(c, x, y, 11, 5, COLORS.wood, COLORS.woodLine);
      rect(c, x + 1, y + 1, 9, 1, COLORS.woodHi);
      outlineRect(c, x + 8, y, 4, 5, COLORS.woodHi, COLORS.woodLine);
      px(c, x + 9, y + 2, COLORS.woodLo);
    }
  },
  stone: (c) => blob(c, 8, 9, 6, 4.5, ROCK, 4),
  iron_ore: (c) => {
    blob(c, 8, 9, 6, 4.5, ROCK, 6);
    for (const [x, y] of [
      [6, 8],
      [10, 10],
      [8, 11],
      [9, 7],
    ] as const)
      px(c, x, y, COLORS.orange);
  },
  fiber: (c) => {
    for (let i = 0; i < 5; i++) line(c, 4 + i * 2, 14, 6 + i, 2, i % 2 ? BUSH.lo : BUSH.mid);
    rect(c, 5, 9, 7, 2, STRAW.lo);
  },
  wheat: (c) => {
    for (let i = 0; i < 4; i++) {
      line(c, 6 + i, 14, 4 + i * 3, 5, COLORS.goldLo);
      rect(c, 3 + i * 3, 2, 2, 4, COLORS.gold);
    }
    rect(c, 5, 10, 6, 2, COLORS.woodLo);
  },
  carrot: (c) => {
    for (let i = 0; i < 9; i++) {
      const w = Math.max(1, 4 - Math.floor(i / 2.5));
      rect(
        c,
        7 - Math.floor(w / 2) + Math.floor(i / 3),
        5 + i,
        w,
        1,
        i % 3 === 2 ? COLORS.orangeLo : COLORS.orange,
      );
    }
    line(c, 6, 5, 4, 1, BUSH.mid);
    line(c, 7, 5, 8, 1, BUSH.lo);
    line(c, 8, 5, 11, 2, BUSH.mid);
  },
  pumpkin: (c) => {
    blob(c, 8, 9.5, 6.5, 5, PUMPKIN, 2, 0.1);
    line(c, 8, 6, 8, 13, PUMPKIN.lo);
    line(c, 5, 7, 5, 12, PUMPKIN.lo);
    line(c, 11, 7, 11, 12, PUMPKIN.lo);
    rect(c, 7, 3, 2, 3, BUSH.lo);
  },
  honey: (c) => {
    outlineRect(c, 4, 5, 9, 10, COLORS.gold, '#7a5a1a');
    rect(c, 5, 6, 2, 7, '#f3d77d');
    outlineRect(c, 3, 2, 11, 4, COLORS.woodHi, COLORS.woodLine);
  },
  wheat_seeds: seedPouch(COLORS.gold),
  carrot_seeds: seedPouch(COLORS.orange),
  pumpkin_seeds: seedPouch('#f6ecd4'),
  plank: (c) => {
    for (const y of [4, 8]) {
      outlineRect(c, 1, y, 14, 4, COLORS.woodHi, COLORS.woodLine);
      rect(c, 3, y + 2, 5, 1, COLORS.wood);
    }
  },
  stone_brick: (c) => {
    outlineRect(c, 1, 5, 14, 8, ROCK.mid, ROCK.line);
    rect(c, 2, 6, 12, 1, ROCK.hi);
    rect(c, 1, 9, 14, 1, ROCK.line);
    rect(c, 7, 5, 1, 4, ROCK.line);
    rect(c, 4, 9, 1, 4, ROCK.line);
    rect(c, 11, 9, 1, 4, ROCK.line);
  },
  rope: (c) => {
    blob(c, 8, 8.5, 6, 5, STRAW, 1, 0);
    blob(c, 8, 8.5, 3.5, 2.8, STRAW, 2, 0);
    rect(c, 7, 8, 2, 1, STRAW.line);
    line(c, 13, 10, 15, 14, STRAW.lo);
  },
  flour: (c) => {
    blob(c, 8, 10, 6, 5, { hi: '#fbf6ea', mid: '#efe5cf', lo: '#d6c6a3', line: '#8a7a5a' }, 3, 0.1);
    rect(c, 6, 3, 4, 3, '#efe5cf');
    rect(c, 5, 5, 6, 1, COLORS.woodLine);
  },
  iron_bar: (c) => {
    for (const y of [9, 5]) {
      rect(c, 2, y + 4, 12, 1, '#4a5256');
      for (let i = 0; i < 4; i++)
        rect(c, 3 + i, y + i, 10 - i * 2, 1, i === 0 ? COLORS.ironHi : COLORS.iron);
    }
  },
  bread: (c) => {
    blob(
      c,
      8,
      9.5,
      7,
      4.5,
      { hi: '#e7b46b', mid: '#c98a45', lo: '#a26a31', line: '#6b4220' },
      7,
      0.1,
    );
    for (const x of [5, 8, 11]) line(c, x, 7, x + 1, 9, '#f1d39a');
  },
  carrot_soup: (c) => {
    blob(
      c,
      8,
      10,
      7,
      4.5,
      { hi: COLORS.woodHi, mid: COLORS.wood, lo: COLORS.woodLo, line: COLORS.woodLine },
      1,
      0,
    );
    blob(c, 8, 8, 5.5, 2, PUMPKIN, 3, 0.1);
    px(c, 6, 8, BUSH.mid);
  },
  pumpkin_pie: (c) => {
    blob(c, 8, 9, 7, 5, { hi: '#e7b46b', mid: '#d29a55', lo: '#a26a31', line: '#6b4220' }, 1, 0);
    blob(c, 8, 8.5, 5, 3.2, PUMPKIN, 5, 0.1);
    line(c, 8, 6, 8, 11, '#e7b46b');
  },
  chair: (c) => {
    outlineRect(c, 4, 1, 3, 13, COLORS.wood, COLORS.woodLine);
    outlineRect(c, 4, 8, 9, 3, COLORS.woodHi, COLORS.woodLine);
    rect(c, 11, 10, 2, 5, COLORS.woodLine);
    rect(c, 4, 13, 2, 2, COLORS.woodLine);
  },
  table: (c) => {
    outlineRect(c, 1, 5, 14, 3, COLORS.woodHi, COLORS.woodLine);
    rect(c, 2, 8, 2, 7, COLORS.woodLine);
    rect(c, 12, 8, 2, 7, COLORS.woodLine);
    rect(c, 4, 9, 8, 1, COLORS.woodLo);
  },
  axe: (c) => {
    line(c, 3, 14, 11, 3, COLORS.woodLo);
    line(c, 4, 14, 12, 3, COLORS.wood);
    blob(
      c,
      11,
      5,
      3.5,
      3.5,
      { hi: COLORS.ironHi, mid: COLORS.iron, lo: COLORS.ironLo, line: '#4a5256' },
      1,
      0,
    );
  },
  pickaxe: (c) => {
    line(c, 3, 14, 10, 4, COLORS.woodLo);
    line(c, 4, 14, 11, 4, COLORS.wood);
    for (let i = 0; i < 11; i++) {
      const x = 3 + i;
      const y = 4 - Math.round(Math.sin((i / 10) * Math.PI) * 2.5) + 1;
      rect(c, x, y, 1, 2, i < 2 || i > 8 ? COLORS.ironLo : COLORS.iron);
    }
  },
  hoe: (c) => {
    line(c, 3, 14, 11, 3, COLORS.woodLo);
    line(c, 4, 14, 12, 3, COLORS.wood);
    rect(c, 9, 2, 6, 2, COLORS.iron);
    rect(c, 13, 2, 2, 4, COLORS.ironLo);
  },
  sickle: (c) => {
    rect(c, 3, 11, 2, 4, COLORS.wood);
    for (let a = 0; a <= 12; a++) {
      const t = (a / 12) * Math.PI * 1.1;
      px(c, 8 - Math.cos(t) * 5, 7 - Math.sin(t) * 5, a < 3 ? COLORS.ironLo : COLORS.iron);
    }
    line(c, 4, 11, 4, 8, COLORS.ironLo);
  },
  hammer: (c) => {
    line(c, 4, 14, 10, 5, COLORS.woodLo);
    line(c, 5, 14, 11, 5, COLORS.wood);
    outlineRect(c, 6, 2, 9, 5, COLORS.iron, '#4a5256');
    rect(c, 7, 3, 3, 1, COLORS.ironHi);
  },
  saw: (c) => {
    for (let i = 0; i < 10; i++)
      rect(c, 4 + i, 5 + Math.floor(i / 3), 1, 6 - Math.floor(i / 3), COLORS.iron);
    for (let i = 0; i < 10; i += 2) px(c, 4 + i, 11, COLORS.ironLo);
    outlineRect(c, 1, 4, 4, 7, COLORS.wood, COLORS.woodLine);
  },
};

/** An item or tool icon at native size (16×16). */
export function renderIcon(id: string): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(16, 16);
  const draw = ICONS[id];
  if (draw) draw(ctx);
  else if (SPRITES[id]) {
    const sprite = renderSprite(SPRITES[id]);
    const scale = Math.min(1, 16 / sprite.height, 16 / sprite.width);
    ctx.drawImage(
      sprite,
      (16 - sprite.width * scale) / 2,
      16 - sprite.height * scale,
      sprite.width * scale,
      sprite.height * scale,
    );
  } else {
    blob(ctx, 8, 8, 5, 5, ROCK, 1, 0);
  }
  return canvas;
}

const iconCache = new Map<string, string>();

/** A data URL of an item or tool icon at native size; scale it up with CSS. */
export function iconUrl(id: string): string {
  const hit = iconCache.get(id);
  if (hit) return hit;
  const url = renderIcon(id).toDataURL();
  iconCache.set(id, url);
  return url;
}

export const ICON_IDS = Object.keys(ICONS);

// ---------------------------------------------------------------------------------------------
// Ground

export type Ground = 'grass' | 'water' | 'path';

function hashTile(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function drawGrass(ctx: Ctx, ox: number, oy: number, tx: number, ty: number) {
  rect(ctx, ox, oy, 16, 16, COLORS.grass[Math.floor(hashTile(tx, ty) * 4)]!);
  for (let i = 0; i < 4; i++) {
    const x = ox + Math.floor(hashTile(tx, ty, i + 61) * 14);
    const y = oy + Math.floor(hashTile(tx, ty, i + 71) * 14);
    rect(ctx, x, y, 2, 2, i % 2 ? '#7aa653' : '#8cb863');
  }
  for (let i = 0; i < 6; i++) {
    const r = hashTile(tx, ty, i + 1);
    const x = ox + Math.floor(r * 16);
    const y = oy + Math.floor(hashTile(tx, ty, i + 11) * 15);
    px(ctx, x, y, i < 4 ? COLORS.grassBlade : COLORS.grassLight);
    if (i < 3) px(ctx, x, y + 1, COLORS.grassBlade);
  }
  if (hashTile(tx, ty, 99) < 0.08) {
    const fx = ox + 3 + Math.floor(hashTile(tx, ty, 7) * 10);
    const fy = oy + 3 + Math.floor(hashTile(tx, ty, 8) * 10);
    const col = COLORS.flowers[Math.floor(hashTile(tx, ty, 9) * 3)]!;
    px(ctx, fx, fy, col);
    px(ctx, fx + 1, fy + 1, col);
    px(ctx, fx - 1, fy + 1, col);
    px(ctx, fx, fy + 2, col);
  }
}

/** Water with a grassy bank on sides that touch land. `land(dx, dy)` says whether a neighbour is land. */
export function drawWater(
  ctx: Ctx,
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  land: (dx: number, dy: number) => boolean,
) {
  rect(ctx, ox, oy, 16, 16, COLORS.water);
  for (let i = 0; i < 3; i++) {
    const x = ox + 2 + Math.floor(hashTile(tx, ty, i + 21) * 10);
    const y = oy + 2 + Math.floor(hashTile(tx, ty, i + 31) * 12);
    rect(ctx, x, y, 3, 1, COLORS.waterHi);
  }
  if (land(0, -1)) {
    rect(ctx, ox, oy, 16, 2, COLORS.bank);
    rect(ctx, ox, oy + 2, 16, 1, COLORS.waterLo);
  }
  if (land(0, 1)) {
    rect(ctx, ox, oy + 14, 16, 1, COLORS.foam);
    rect(ctx, ox, oy + 15, 16, 1, COLORS.bank);
  }
  if (land(-1, 0)) {
    rect(ctx, ox, oy, 1, 16, COLORS.bank);
    rect(ctx, ox + 1, oy, 1, 16, COLORS.foam);
  }
  if (land(1, 0)) {
    rect(ctx, ox + 15, oy, 1, 16, COLORS.bank);
    rect(ctx, ox + 14, oy, 1, 16, COLORS.foam);
  }
}

export function drawPath(
  ctx: Ctx,
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  path: (dx: number, dy: number) => boolean,
) {
  rect(ctx, ox, oy, 16, 16, COLORS.path);
  for (let i = 0; i < 5; i++) {
    const x = ox + 1 + Math.floor(hashTile(tx, ty, i + 41) * 14);
    const y = oy + 1 + Math.floor(hashTile(tx, ty, i + 51) * 14);
    px(ctx, x, y, i % 2 ? COLORS.pathLo : COLORS.pathHi);
  }
  // Soft grass edges where the path ends.
  if (!path(0, -1))
    for (let x = 0; x < 16; x += 2) px(ctx, ox + x + (ty % 2), oy, COLORS.grass[0]!);
  if (!path(0, 1)) for (let x = 1; x < 16; x += 2) px(ctx, ox + x, oy + 15, COLORS.pathLo);
  if (!path(-1, 0))
    for (let y = 0; y < 16; y += 2) px(ctx, ox, oy + y + (tx % 2), COLORS.grass[0]!);
  if (!path(1, 0)) for (let y = 1; y < 16; y += 2) px(ctx, ox + 15, oy + y, COLORS.pathLo);
}
