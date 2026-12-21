'use client';

/** A small whole-number input for quantities (1–max). */
export function Qty({
  value,
  onChange,
  max = 99,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  max?: number;
  label: string;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={max}
      value={value}
      aria-label={label}
      onChange={(e) => {
        const n = Math.floor(Number(e.target.value));
        onChange(Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : 1);
      }}
      className="field text-center tabular"
      style={{ width: '4.5rem', height: '2rem', padding: '0 0.5rem' }}
    />
  );
}
