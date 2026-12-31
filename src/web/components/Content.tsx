// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The content of a block, read when the user opens it and shown as text, markdown or JSON. It is
// redacted until the user reveals it. The reveal lives in this component, so it ends with it.
import { useEffect, useState, type JSX } from "react";
import type { Block, BlockContent } from "../../core/types.js";
import { fetchContent } from "../lib/content.js";
import { JsonView, markRedactions } from "./JsonView.js";
import { LongText } from "./LongText.js";
import { Markdown } from "./Markdown.js";

const STEP = 20_000;

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; body: BlockContent };

function Body({ body, markdown }: { body: BlockContent; markdown: boolean }): JSX.Element | null {
  if (body.content === "") return body.note ? null : <p className="hint">This block has no text.</p>;
  if (body.contentType === "json") {
    try {
      return <JsonView value={JSON.parse(body.content) as unknown} />;
    } catch {
      /* shown as text */
    }
  }
  if (markdown && body.contentType === "markdown") return <LongText text={body.content} step={STEP} render={(s) => <Markdown source={s} />} />;
  return <LongText text={body.content} step={STEP} render={(s) => <div className="plain" tabIndex={0} role="region" aria-label="Content">{markRedactions(s)}</div>} />;
}

/** Mount it with the block id as `key`: one reveal is for one block. */
export function BlockBody({ sessionId, block }: { sessionId: string; block: Block }): JSX.Element {
  const [reveal, setReveal] = useState(false);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  // A live block can change. While it is read again, the last answer stays on screen.
  const version = `${block.state}|${block.status}|${block.chars}|${block.ref?.byteOffset}`;
  useEffect(() => {
    let live = true;
    fetchContent(sessionId, block.id, reveal).then(
      (body) => live && setLoad({ state: "ok", body }),
      (e: unknown) => live && setLoad({ state: "error", message: (e as Error).message }),
    );
    return () => {
      live = false;
    };
  }, [sessionId, block.id, reveal, version]);

  if (load.state === "loading") return <p className="hint" role="status">Loading the content…</p>;
  if (load.state === "error") return <p className="note" role="alert">The content could not be read: {load.message}</p>;
  const { body } = load;
  // Tool output is not prose: markdown would join its lines.
  const markdown = !block.call && block.aspect !== "Tool output";
  return (
    <>
      {body.redacted && (
        <div className="note reveal">
          <span>{`${body.findings.length} secret ${body.findings.length === 1 ? "value" : "values"} masked.`}</span>
          <button type="button" className="btn" onClick={() => setReveal(true)}>Reveal</button>
        </div>
      )}
      {body.revealed && <p className="note">Revealed until you close this block.</p>}
      <Body body={body} markdown={markdown} />
      {body.note && <p className="note">{body.note}</p>}
    </>
  );
}
