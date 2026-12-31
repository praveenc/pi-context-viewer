// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The harness parts as the page shows them: one color and one explanation each.
// Parts that touch in a stack differ enough for the common forms of color blindness.
import type { Aspect } from "../../core/types.js";

const HEX: Record<Aspect, readonly [light: string, dark: string]> = {
  "System prompt": ["#4a5878", "#c3d0dc"],
  "Tool schemas": ["#00a88a", "#2bb3a3"],
  Skills: ["#6a4ce2", "#a97bf0"],
  "Context files": ["#4aa63c", "#5fb93a"],
  Files: ["#8a4b0f", "#3b86f7"],
  Conversation: ["#f47230", "#f1a23a"],
  "Tool calls": ["#8a92a3", "#64829c"],
  "Tool output": ["#257de0", "#82aaff"],
  Extensions: ["#d9558f", "#ea79a3"],
  Other: ["#c3c8d1", "#4d6a83"],
};

export const PART_TIP: Record<Aspect, string> = {
  "System prompt": "The instructions of pi, sent with every request.",
  "Tool schemas": "Descriptions of the tools that the agent can call, sent with every request.",
  Skills: "The skill index, and the text of each skill that was loaded.",
  "Context files": "Project instructions that pi puts in the prompt, for example AGENTS.md.",
  Files: "Files and images attached during the conversation.",
  Conversation: "Prompts, reasoning, responses and summaries.",
  "Tool calls": "The calls that the agent made, with their arguments.",
  "Tool output": "What the tools returned.",
  Extensions: "Prompt sections and messages that extensions added.",
  Other: "Tokens that the session file does not explain, and unknown items.",
};

export const partColor = (p: Aspect): string => `light-dark(${HEX[p].join(", ")})`;
