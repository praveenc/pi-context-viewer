import * as fc from "fast-check";

/** Any fixed number. With it, each run and each machine gets the same cases. */
const SEED = 20_261_231;

/**
 * Check a property whose test also counts how often it reaches a rare case. Random cases reach it a
 * different number of times in each run, so a limit on that count fails now and then. This function
 * checks fixed cases first, calls `reached` to look at the counts, and then checks new random cases.
 */
export async function assertWithCoverage<T>(property: Parameters<typeof fc.assert<T>>[0], numRuns: number, reached: () => void): Promise<void> {
  await fc.assert(property, { numRuns, seed: SEED });
  reached();
  await fc.assert(property, { numRuns });
}
