// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The session id pattern, shared by the server, the CLI and the web client. An id comes from disk
// or from a URL. It is matched against the session listing and never becomes a path.

export const SESSION_ID_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
