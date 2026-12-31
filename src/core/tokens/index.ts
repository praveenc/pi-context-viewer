// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Token estimation. A session file can hold token totals but no size per block, so the tokens of a
// block are estimated from its characters. A real tokenizer can register for a model id later.

interface EstimateContext {
  /** Characters per token: measured from a reported total, or DEFAULT_RATIO before there is one. */
  ratio: number;
  model: string;
}

export interface TokenEstimator {
  readonly id: string;
  estimate(chars: number, ctx: EstimateContext): number;
}

/** Characters per token before a reported total gives a measured ratio. */
export const DEFAULT_RATIO = 2.6;

/** Characters divided by the ratio. */
export const charRatio: TokenEstimator = {
  id: "char-ratio",
  estimate(chars, ctx) {
    const r = ctx.ratio > 0 && Number.isFinite(ctx.ratio) ? ctx.ratio : DEFAULT_RATIO;
    return chars / r;
  },
};

const registry = new Map<string, TokenEstimator>();

/** Register an estimator for one model id as the session file names it. */
export function registerEstimator(model: string, e: TokenEstimator): void {
  registry.set(model, e);
}

export function unregisterEstimator(model: string): void {
  registry.delete(model);
}

/** The estimator for a model: a registered one, else the character ratio. */
export function estimatorFor(model: string): TokenEstimator {
  return registry.get(model) ?? charRatio;
}
