// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// A very long text is cut, and the user asks for more of it step by step.
import { useState, type JSX, type ReactNode } from "react";

export function LongText({ text, step, render }: { text: string; step: number; render: (shown: string) => ReactNode }): JSX.Element {
  const [limit, setLimit] = useState(step);
  if (text.length <= limit) return <>{render(text)}</>;
  return (
    <>
      {render(text.slice(0, limit))}
      <button type="button" className="btn more" onClick={() => setLimit(limit + step * 5)}>
        {`Show more (${limit.toLocaleString("en-US")} of ${text.length.toLocaleString("en-US")} characters shown)`}
      </button>
    </>
  );
}
