'use client';

import { COINS_PER_STUDY_HOUR, type LeisurePrice } from '@studyfocus/shared';

/** Price editor for one leisure site. The price is entered in study hours (1 hour = 100 coins). */
export function LeisurePriceFields({
  label,
  value,
  onChange,
  suggested,
  disabled,
}: {
  label: string;
  value: LeisurePrice;
  onChange: (next: LeisurePrice) => void;
  suggested?: LeisurePrice;
  disabled?: boolean;
}) {
  const hours = value.priceCoins / COINS_PER_STUDY_HOUR;
  const idBase = label.toLowerCase().replace(/\W+/g, '-');
  return (
    <fieldset className="grid grid-cols-3 gap-3" disabled={disabled}>
      <legend className="col-span-3 mb-2 flex w-full items-baseline justify-between gap-2">
        <span className="font-semibold">{label}</span>
        {suggested ? (
          <span className="hint">
            Suggested: {suggested.blockMinutes} min for{' '}
            {suggested.priceCoins / COINS_PER_STUDY_HOUR} h, cap {suggested.dailyCapMinutes} min
          </span>
        ) : null}
      </legend>
      <div>
        <label className="label" htmlFor={`${idBase}-block`}>
          Minutes per buy
        </label>
        <input
          id={`${idBase}-block`}
          className="field tabular"
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          value={value.blockMinutes}
          onChange={(e) => onChange({ ...value, blockMinutes: Math.round(Number(e.target.value)) })}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${idBase}-price`}>
          Price (study hours)
        </label>
        <input
          id={`${idBase}-price`}
          className="field tabular"
          type="number"
          inputMode="decimal"
          min={0.25}
          step={0.25}
          value={hours}
          onChange={(e) =>
            onChange({
              ...value,
              priceCoins: Math.round(Number(e.target.value) * COINS_PER_STUDY_HOUR),
            })
          }
        />
        <p className="hint mt-1 tabular">= {value.priceCoins} coins</p>
      </div>
      <div>
        <label className="label" htmlFor={`${idBase}-cap`}>
          Daily cap (min)
        </label>
        <input
          id={`${idBase}-cap`}
          className="field tabular"
          type="number"
          inputMode="numeric"
          min={1}
          max={240}
          value={value.dailyCapMinutes}
          onChange={(e) =>
            onChange({ ...value, dailyCapMinutes: Math.round(Number(e.target.value)) })
          }
        />
      </div>
    </fieldset>
  );
}
