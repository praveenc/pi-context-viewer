// The usage point of each request: totals, window size and provenance (contract sections 6 to 8).
import type { CompiledManifest } from "../manifest/index.js";
import type { BlockTypeDef, GroupId, Provenance, SessionView } from "../types.js";
import { spendOf } from "./cost.js";
import type { Entry, Usage } from "./entry.js";
import { scaleOf } from "./sizes.js";
import type { RequestState } from "./window.js";

type UsagePoint = SessionView["usage"][number];
type GroupTokens = Record<GroupId, number>;

/** A request, with what its blocks need. */
export interface Request {
  entry: Entry;
  point: UsagePoint;
  /** `promptTokens / sizeTokens * 100`. */
  percent: number | null;
  /** The factor on the estimates of its blocks. */
  scale: number;
  /** Tokens that no block explains. */
  gap: number;
}

export const GAP = "unattributed";
export const noGroups = (): GroupTokens => ({ "always-on": 0, "on-demand": 0, conversation: 0, "tool-io": 0, other: 0 });
export const gapGroup = (promptRecorded: boolean): GroupId => (promptRecorded ? "other" : "always-on");

const REGION = /^(?:us|eu|apac|global|jp|au)\./;

/** The window size that the numbers of the provider give, when it made the total from a percentage. */
function sizeFromPercent(percent: number | undefined, total: number | null): number | null {
  if (percent === undefined || percent < 0.1 || total === null) return null;
  const size = Math.round(total / (percent / 100) / 1000) * 1000;
  return size > 0 && Math.abs(total - Math.round((percent / 100) * size)) <= 1 ? size : null;
}

function sizeFromManifest(m: CompiledManifest, provider: string, model: string): number | null {
  const sizes = m.manifest.windowSizes ?? {};
  for (const k of [`${provider}/${model}`, model, model.replace(REGION, "")]) if (Object.hasOwn(sizes, k)) return sizes[k]!;
  return null;
}

const promptTotal = (u: Usage | undefined): number | null => (u ? u.input + u.cacheRead + u.cacheWrite : 0) || null;

export function readRequest(s: RequestState, request: number, turnIndex: number, thinkingLevel: string, manifest: CompiledManifest): Request {
  const { entry, raw, promptRecorded } = s;
  const u = entry.usage;
  const provider = entry.provider ?? "";
  const model = entry.model ?? "";
  const total = promptTotal(u);
  const derived = sizeFromPercent(u?.percent, total);
  const sizeTokens = derived ?? sizeFromManifest(manifest, provider, model);
  const promptProvenance: Provenance = derived !== null ? "derived" : total === null ? "estimated" : "reported";

  const sum = [...raw.values()].reduce((a, b) => a + b, 0);
  const scale = scaleOf(sum, total);
  const rest = total === null ? 0 : total - sum;
  const gap = rest >= 1 ? rest : 0;
  const byType: Record<string, number> = {};
  const groups = noGroups();
  const add = (def: Pick<BlockTypeDef, "id" | "group">, tokens: number): void => {
    if (tokens === 0) return;
    byType[def.id] = tokens;
    groups[def.group] += tokens;
  };
  for (const [def, tokens] of raw) add(def, tokens * scale);
  add({ id: GAP, group: gapGroup(promptRecorded) }, gap);

  const point: UsagePoint = {
    request, entryId: entry.id, timestamp: entry.timestamp, turnIndex, provider, model,
    thinkingLevel: entry.thinkingLevel ?? thinkingLevel,
    epoch: s.epoch,
    promptTokens: total, promptProvenance,
    outputTokens: u?.output ?? null, cacheRead: u?.cacheRead ?? null, cacheReadProvenance: u?.cacheEstimated ? "estimated" : "reported", cacheWrite: u?.cacheWrite ?? null,
    sizeTokens, sizeProvenance: sizeTokens === null ? null : "derived",
    used: total ?? sum,
    cost: spendOf(u).cost,
    groups, byType, promptRecorded,
  };
  return { entry, point, percent: total === null || sizeTokens === null ? null : (total / sizeTokens) * 100, scale, gap };
}
