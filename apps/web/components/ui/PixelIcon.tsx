/** Tiny pixel-art icons drawn from string grids, so they stay crisp at any integer scale. */

const PALETTE: Record<string, string> = {
  g: '#3d6b45',
  G: '#79a862',
  p: '#a6563a',
  P: '#d68c60',
  y: '#a97a1f',
  Y: '#e2b74c',
  w: '#f6e7b0',
  k: '#1e2721',
};

const ICONS = {
  sprout: [
    '..........',
    '....gg....',
    '...gGGg...',
    '.gg.gg.gg.',
    'gGGg.g.gGg',
    '.ggg.g.gg.',
    '...pppp...',
    '...PPPP...',
    '....pp....',
    '..........',
  ],
  coin: [
    '..yyyy..',
    '.yYYYYy.',
    'yYwYYYYy',
    'yYwYYYYy',
    'yYYYYYYy',
    'yYYYYYYy',
    '.yYYYYy.',
    '..yyyy..',
  ],
} as const;

export type PixelIconName = keyof typeof ICONS;

export function PixelIcon({
  name,
  size = 16,
  className,
  title,
}: {
  name: PixelIconName;
  size?: number;
  className?: string;
  title?: string;
}) {
  const grid = ICONS[name];
  const w = grid[0]!.length;
  const h = grid.length;
  const rects: React.ReactNode[] = [];
  grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const fill = PALETTE[ch];
      if (fill)
        rects.push(<rect key={`${x},${y}`} x={x} y={y} width={1.02} height={1.02} fill={fill} />);
    }),
  );
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      shapeRendering="crispEdges"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {rects}
    </svg>
  );
}
