import React from 'react';
import { Check } from 'lucide-react';
import {
  CATEGORIES,
  ageFitsCategory,
  categoryAgeError,
  categoryRangeText,
  type DelegateCategory,
} from '../../utils/categories';

interface CategoryPickerProps {
  value: string;
  onChange: (value: DelegateCategory | '') => void;
  /** Current age as typed; categories it does not fit are marked, and a selected mismatch is explained. */
  age?: number | null;
  required?: boolean;
  compact?: boolean;
  /** Visual theme: the public form sits on light cards, the dashboard on the SIDLAK theme. */
  className?: string;
}

/** Four clickable categories (single choice). Clicking the chosen one again clears it. */
export const CategoryPicker: React.FC<CategoryPickerProps> = ({
  value,
  onChange,
  age = null,
  required = false,
  compact = false,
  className = '',
}) => {
  const error = categoryAgeError(value, age);
  return (
    <div className={className}>
      <div
        role="radiogroup"
        aria-label="Registration category"
        aria-required={required}
        className={compact ? 'grid grid-cols-2 gap-1.5' : 'grid gap-2 sm:grid-cols-2'}
      >
        {CATEGORIES.map((c) => {
          const selected = value === c.key;
          const mismatch = !selected && !ageFitsCategory(c.key, age);
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? '' : c.key)}
              className={`flex items-start gap-2.5 rounded-lg border text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50 ${
                compact ? 'px-2.5 py-2' : 'px-3.5 py-3'
              } ${
                selected
                  ? 'border-amber-600 bg-amber-50 text-amber-950 ring-1 ring-amber-600/30'
                  : mismatch
                    ? 'border-stone-200 bg-stone-50/60 text-stone-400 hover:border-stone-300'
                    : 'border-stone-200 bg-white text-stone-800 hover:border-amber-400 hover:bg-amber-50/40'
              }`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  selected ? 'border-amber-700 bg-amber-700 text-white' : 'border-stone-300 bg-white'
                }`}
              >
                {selected && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className={`block font-semibold leading-snug ${compact ? 'text-xs' : 'text-sm'}`}>
                  {compact ? c.short : c.label}
                </span>
                <span className={`block ${compact ? 'text-[11px]' : 'text-xs'} ${selected ? 'text-amber-900/80' : 'text-stone-500'}`}>
                  {categoryRangeText(c)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
};
