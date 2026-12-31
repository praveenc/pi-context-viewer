// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Shared building blocks.
import type { JSX } from "react";

/** A row of buttons of which one is on. */
export function Seg<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: readonly { id: T; label: string; tip?: string }[]; onChange: (v: T) => void; testId?: string }): JSX.Element {
  return (
    <div className="seg" role="group" aria-label={label} data-testid={testId}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} data-tip={o.tip} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}
