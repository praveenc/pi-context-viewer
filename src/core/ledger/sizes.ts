// Token estimates of blocks, and their sums per request (contract section 8).
import { charRatio, DEFAULT_RATIO, estimatorFor } from "../tokens/index.js";
import type { BlockTypeDef } from "../types.js";
import type { Held } from "./blocks.js";

const IMAGE_TOKENS = 1200;

/** The estimate of a block for one model, before any scaling. */
export function rawTokens(b: Held, model: string): number {
  return b.piece.image ? IMAGE_TOKENS : estimatorFor(model).estimate(b.piece.chars, { model, ratio: DEFAULT_RATIO });
}

/** The factor that makes the blocks fit the total. They never grow. */
export const scaleOf = (raw: number, total: number | null): number => (total !== null && raw > total ? total / raw : 1);

interface Sum {
  tokens: number;
  /** Blocks with tokens. At 0 the sum is exactly 0, whatever the rounding errors were. */
  blocks: number;
}

/**
 * The running sums of the blocks in the window, so a request costs no walk over its blocks. Thinking
 * is summed apart for each model that wrote it, because only that model gets it back.
 */
export class Tally {
  private readonly held = new Set<Held>();
  private readonly sums = new Map<string, Map<BlockTypeDef, Sum>>();
  private model = "";
  private estimator = estimatorFor("");

  add(b: Held): void {
    this.held.add(b);
    this.count(b, 1);
  }

  remove(b: Held): void {
    if (this.held.delete(b)) this.count(b, -1);
  }

  clear(): void {
    this.held.clear();
    this.sums.clear();
  }

  private count(b: Held, sign: 1 | -1): void {
    const tokens = rawTokens(b, this.model);
    if (tokens === 0) return;
    let types = this.sums.get(b.author);
    if (!types) this.sums.set(b.author, (types = new Map()));
    let s = types.get(b.def);
    if (!s) types.set(b.def, (s = { tokens: 0, blocks: 0 }));
    s.blocks += sign;
    s.tokens = s.blocks === 0 ? 0 : s.tokens + sign * tokens;
  }

  /** Tokens per block type in a request to `model`, whose own thinking has the author `author`. */
  read(author: string, model: string): Map<BlockTypeDef, number> {
    const next = estimatorFor(model);
    // Only a registered estimator can give another number for another model.
    const recount = next !== this.estimator || (next !== charRatio && model !== this.model);
    this.model = model;
    this.estimator = next;
    if (recount) {
      this.sums.clear();
      for (const b of this.held) this.count(b, 1);
    }
    const out = new Map<BlockTypeDef, number>();
    for (const key of author === "" ? [""] : ["", author]) {
      for (const [def, s] of this.sums.get(key) ?? []) if (s.blocks > 0) out.set(def, (out.get(def) ?? 0) + s.tokens);
    }
    return out;
  }
}
