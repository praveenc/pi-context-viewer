// An adapter with no sessions. It stands in until the pi adapter exists.
import type { SessionView } from "../types.js";
import type { Adapter } from "./adapter.js";

const emptyView = (): SessionView => ({
  session: { title: "", model: "", provider: "", thinkingLevel: "", workspace: "" },
  window: {
    sizeTokens: null,
    sizeProvenance: null,
    usedTokens: 0,
    usedProvenance: "estimated",
    usageKnown: false,
    waitingTokens: 0,
    usagePercentage: null,
    epoch: 0,
    groups: { "always-on": 0, "on-demand": 0, conversation: 0, "tool-io": 0, other: 0 },
  },
  blocks: [],
  turns: [],
  usage: [],
  cost: null,
  branches: { other: 0 },
  diagnostics: { lines: 0, malformedLines: 0, extraHeaders: 0, duplicateIds: 0, missingParents: 0, unknownTypes: {}, missingFields: {} },
});

export const stubAdapter: Adapter = {
  list: () => [],
  find: () => null,
  open: () => ({ apply: () => undefined, reset: () => undefined, view: emptyView }),
  readBlock: () => null,
};
