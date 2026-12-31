// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The built-in block-type manifest. Users extend it with ~/.config/pi-context-viewer/block-types.json,
// merged by id.
//
// The adapter names each event with one of MATCH_EVENTS and gives it flat fields. `where` compares
// those fields. The built-in types use one field: `kind` of an assistant event, "reasoning" or "text".
import { ASPECTS, type Manifest } from "../types.js";

const [SYSTEM, SCHEMAS, SKILLS, CONTEXT, FILES, CONVERSATION, CALLS, OUTPUT, EXTENSIONS, OTHER] = ASPECTS;

export const BUILTIN_MANIFEST: Manifest = {
  schema: 1,
  // These extensions add a new copy on each reload and send only the last one (D-07).
  lastCopyOnly: ["kiro-steering", "brazil-workspace", "kiro-agent-context"],
  types: [
    // Always-on
    { id: "system.section", group: "always-on", aspect: SYSTEM, label: "System prompt section", icon: "cpu", color: "#4f46e5", match: { event: "system_section" } },
    { id: "system.content", group: "always-on", aspect: SYSTEM, label: "System prompt text", icon: "cpu", color: "#6366f1", match: { event: "system_content" } },
    { id: "tools.guide", group: "always-on", aspect: SCHEMAS, label: "Tool guide in the prompt", icon: "list", color: "#155e75", match: { event: "tool_guide" } },
    { id: "tools.spec", group: "always-on", aspect: SCHEMAS, label: "Tool schema", icon: "wrench", color: "#0e7490", match: { event: "tool_spec" } },
    { id: "index.skills", group: "always-on", aspect: SKILLS, label: "Skill index", icon: "list", color: "#7c3aed", match: { event: "skill_index" } },
    { id: "context.file", group: "always-on", aspect: CONTEXT, label: "Context file", icon: "file", color: "#b45309", match: { event: "context_file" } },
    { id: "context.wrapper", group: "always-on", aspect: CONTEXT, label: "Text around context files", icon: "folder", color: "#92400e", match: { event: "context_wrapper" } },
    { id: "extension.section", group: "always-on", aspect: EXTENSIONS, label: "Extension prompt section", icon: "plug", color: "#be185d", match: { event: "extension_section" } },
    // On-demand
    { id: "skill.body", group: "on-demand", aspect: SKILLS, label: "Skill body", icon: "book-open", color: "#6d28d9", match: { event: "skill_body" } },
    { id: "context.attached", group: "on-demand", aspect: FILES, label: "Attached file", icon: "paperclip", color: "#0369a1", match: { event: "attached_file" } },
    { id: "extension.message", group: "on-demand", aspect: EXTENSIONS, label: "Extension message", icon: "plug", color: "#db2777", match: { event: "extension_message" } },
    { id: "media", group: "on-demand", aspect: FILES, label: "Media", icon: "image", color: "#0284c7", match: { event: "media" } },
    // Conversation
    { id: "user.prompt", group: "conversation", aspect: CONVERSATION, label: "User prompt", icon: "user", color: "#2563eb", match: { event: "user" } },
    { id: "assistant.reasoning", group: "conversation", aspect: CONVERSATION, label: "Reasoning", icon: "lightbulb", color: "#d97706", match: { event: "assistant", where: { kind: "reasoning" } } },
    { id: "assistant.response", group: "conversation", aspect: CONVERSATION, label: "Assistant response", icon: "message", color: "#059669", match: { event: "assistant" } },
    { id: "compaction.summary", group: "conversation", aspect: CONVERSATION, label: "Compaction summary", icon: "archive", color: "#78716c", match: { event: "compaction_summary" } },
    { id: "branch.summary", group: "conversation", aspect: CONVERSATION, label: "Branch summary", icon: "git-branch", color: "#57534e", match: { event: "branch_summary" } },
    // Tool I/O
    { id: "tool.call", group: "tool-io", aspect: CALLS, label: "Tool call", icon: "terminal", color: "#475569", match: { event: "tool_call" } },
    { id: "tool.result", group: "tool-io", aspect: OUTPUT, label: "Tool result", icon: "output", color: "#f47230", match: { event: "tool_result" } },
    { id: "user.bash", group: "tool-io", aspect: OUTPUT, label: "User shell command", icon: "terminal", color: "#c2410c", match: { event: "user_bash" } },
    // Other
    { id: "unattributed", group: "other", aspect: OTHER, label: "Unattributed", icon: "help", color: "#9ca3af", description: "Tokens that the provider counted and no block explains." },
    { id: "unknown", group: "other", aspect: OTHER, label: "Unknown entry", icon: "alert", color: "#525252", match: { event: "unknown" } },
  ],
};

/** Icon names the UI can draw. A manifest that names another icon is rejected. */
export const ICONS = [
  "cpu", "wrench", "plug", "list", "users", "zap", "compass", "folder", "file", "brain", "box",
  "paperclip", "book-open", "download", "message-dashed", "user", "lightbulb", "archive", "message",
  "terminal", "output", "git-branch", "image", "anchor", "database", "help", "alert", "star", "tag",
  "flag", "shield", "search", "globe", "code", "key",
] as const;

export const MATCH_EVENTS = [
  "system_section", "system_content", "tool_guide", "tool_spec", "skill_index", "context_file", "context_wrapper",
  "extension_section", "skill_body", "attached_file", "extension_message", "media", "user", "assistant",
  "compaction_summary", "branch_summary", "tool_call", "tool_result", "user_bash", "unknown",
] as const;
