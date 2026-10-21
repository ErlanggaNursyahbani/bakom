/**
 * Post-login target: only same-site relative paths. Rejects "//evil", "/\\evil" and paths with
 * whitespace/control chars (browsers strip "/\t/evil" to "//evil").
 */
export function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(?![/\\])[^\s\\]*$/.test(s) && !s.startsWith("/login") ? s : "/";
}
