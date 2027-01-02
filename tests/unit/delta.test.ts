// The cost of an update: a long session has many blocks, and few of them change.
import { expect, it } from "vitest";
import type { Block } from "../../src/core/types.js";
import { diff, remember } from "../../src/server/delta.js";
import { viewOf } from "../helpers/fake-adapter.js";
import { toText } from "../helpers/store.js";

it("AC-09 an update writes each block as JSON one time", () => {
  const v = viewOf(toText([{ k: "user", text: "hello" }]));
  let writes = 0;
  const plain = v.blocks[0]!;
  const counted = Object.assign(Object.create({ toJSON: () => ((writes += 1), plain) }) as Block, plain);
  const sent = remember(v);
  const next = { ...v, blocks: [counted], session: { ...v.session, title: "New" } };
  expect(diff(sent, remember(next), next, 2)).toMatchObject({ seq: 2, added: [], updated: [], session: { title: "New" } });
  expect(writes).toBe(1);
});
