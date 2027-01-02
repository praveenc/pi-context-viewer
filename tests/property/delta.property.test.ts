// The state that the client builds from a snapshot and deltas is the state of a fresh snapshot.
import * as fc from "fast-check";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { headerFigures } from "../../src/core/header.js";
import type { SessionHeader, SessionView } from "../../src/core/types.js";
import { diff, remember, snapshotOf } from "../../src/server/delta.js";
import { enqueue, getState } from "../../src/web/lib/store.js";
import { viewOf, type FakeEntry } from "../helpers/fake-adapter.js";
import { assertWithCoverage } from "../helpers/property.js";
import { toText } from "../helpers/store.js";

let frame: () => void = () => undefined;
beforeAll(() => void vi.stubGlobal("requestAnimationFrame", (fn: () => void) => ((frame = fn), 1)));
afterAll(() => void vi.unstubAllGlobals());

const text = fc.string({ maxLength: 12 });
const entry: fc.Arbitrary<FakeEntry> = fc.oneof(
  fc.record({ k: fc.constant("meta" as const), title: text }),
  fc.record({ k: fc.constant("user" as const), text }),
  fc.record({ k: fc.constant("reply" as const), items: fc.array(fc.record({ kind: fc.constantFrom("reasoning" as const, "text" as const), text }), { maxLength: 3 }), usd: fc.constantFrom(0, 0.25) }),
  fc.record({ k: fc.constant("result" as const), tool: fc.constant("demo"), output: text }),
  fc.record({ k: fc.constant("compact" as const), summary: text }),
  fc.record({ k: fc.constant("back" as const), turn: fc.nat(3) }),
);

const header = (v: SessionView): SessionHeader => ({ id: "s", live: "live", lastActivity: "2026-01-01T00:00:00.000Z", ...v.session, ...headerFigures(v) });

it("AC-09 a snapshot plus deltas equals a fresh snapshot, for any session", async () => {
  let deltas = 0;
  let resyncs = 0;
  await assertWithCoverage(
    fc.property(fc.array(fc.array(entry, { maxLength: 4 }), { minLength: 1, maxLength: 8 }), (steps) => {
      const all: FakeEntry[] = [];
      let v = viewOf("");
      let seq = 1;
      enqueue({ kind: "snapshot", data: snapshotOf(header(v), v, seq) });
      for (const step of steps) {
        all.push(...step);
        const next = viewOf(toText(all));
        const d = diff(remember(v), remember(next), next, ++seq);
        if (d === "resync") resyncs += 1;
        else if (d) deltas += 1;
        if (d === null) expect(next).toEqual(v);
        else enqueue(d === "resync" ? { kind: "snapshot", data: snapshotOf(header(next), next, seq) } : { kind: "delta", data: d });
        v = next;
      }
      frame();
      const { header: got, updatedAt: _, ...rest } = getState().data!;
      const { session: _s, ...want } = v;
      expect(rest).toEqual(want);
      expect(got).toEqual(header(v));
    }),
    300,
    // Both ways must have been taken, or the test shows little.
    () => {
      expect(deltas).toBeGreaterThan(50);
      expect(resyncs).toBeGreaterThan(20);
    },
  );
});
