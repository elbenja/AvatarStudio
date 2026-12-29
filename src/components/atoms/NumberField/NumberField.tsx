import { useState } from 'react';

export function NumberField({ label, value, step, change }: { label: string; value: number; step: number; change: (value: number) => void }) {
  const [draft, setDraft] = useState<string>();
  return <input type="number" step={step} aria-label={label} value={draft ?? Number(value.toFixed(2))}
    onChange={e => setDraft(e.target.value)}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur();
      if (e.key === 'Escape') { setDraft(undefined); e.currentTarget.value = String(value); e.currentTarget.blur(); }
    }}
    onBlur={e => {
      const next = e.currentTarget.valueAsNumber;
      if (draft !== undefined && Number.isFinite(next) && next !== value) change(next);
      setDraft(undefined);
    }} />;
}
