// The live figures of a session header, from the window. The server and the web client share this.
import type { SessionHeader, SessionView } from "./types.js";

export function headerFigures(v: Pick<SessionView, "window" | "cost">): Pick<SessionHeader, "contextTokens" | "contextPct" | "cost"> {
  const { usedTokens, usageKnown, usagePercentage } = v.window;
  return { contextTokens: usageKnown ? usedTokens : null, contextPct: usagePercentage, cost: v.cost };
}
