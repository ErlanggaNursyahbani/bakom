/**
 * Short-lived, per-instance memo for read-only queries on pipeline-owned tables. The data changes only when the
 * pipeline runs (a few times a day) and the dashboard fires dozens of heavy aggregates per page, so a minute or two of
 * staleness costs nothing and keeps the small database responsive. Tables a user can change (accounts, sessions,
 * login throttle, notifications, reports, settings, audit, org actions) are never cached, and any write clears it all.
 * Results keep their types (Date stays Date), which Next's own data cache would not.
 */
type Run = (...args: unknown[]) => unknown;

const MAX_ENTRIES = 300;
const NEVER = /\b(users|sessions|login_attempts|audit_log|notifications|generated_reports|report_jobs|settings|settings_history|briefs|brief_versions|brief_approvals|org_actions|org_action_status_history|org_units|schema_migrations)\b/i;
const PIPELINE = /\b(articles|clusters|editions|issue_snapshots|issues|kl_topic_edges|media_outlets|official_sentiment|officials|institutions|outlet_stats|program_snapshots|programs|recommendations|series|series_meta|social_posts|source_status|statements|pipeline_runs)\b/i;
const WRITE = /^\s*(insert|update|delete|truncate|merge)\b/i;
const READ = /^\s*(select|with)\b/i;

const entries = new Map<string, { at: number; result: Promise<unknown> }>();

export function clearQueryCache(): void {
  entries.clear();
}

function ttlMs(): number {
  return Number(process.env.BAKOM_QUERY_CACHE_SECONDS ?? 90) * 1000;
}

/** Cache key for the parameters, or null when one is not a plain value (nested fragments, objects). */
function paramKey(params: unknown[]): string | null {
  const parts: string[] = [];
  for (const p of params) {
    if (p instanceof Date) parts.push(`d${p.getTime()}`);
    else if (p === null || p === undefined || ["string", "number", "boolean"].includes(typeof p)) parts.push(`${typeof p}:${String(p)}`);
    else if (Array.isArray(p) && p.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x))) parts.push(`a${JSON.stringify(p)}`);
    else return null;
  }
  return parts.join("\u0001");
}

/**
 * Runs a tagged-template query, through the cache when it is a cacheable read; `run` is the real sql tag.
 * Returns the real (lazy) query object, so it still works as an inline fragment inside another query; only when it is
 * awaited does it consult the cache, and it only reaches the database on a miss.
 */
export function cachedQuery(run: Run, args: unknown[]): unknown {
  const [strings, ...params] = args;
  const tagged = Array.isArray(strings) && "raw" in strings;
  if (!tagged || !ttlMs()) return run(...args);
  const text = (strings as string[]).join("?");
  if (WRITE.test(text)) {
    entries.clear();
    return run(...args);
  }
  const params_ = paramKey(params);
  if (!READ.test(text) || NEVER.test(text) || !PIPELINE.test(text) || params_ === null) return run(...args);

  const key = `${text}\u0002${params_}`;
  const pending = run(...args) as { then: (...a: unknown[]) => unknown };
  const execute = pending.then.bind(pending);
  pending.then = (onFulfilled: unknown, onRejected: unknown) => {
    const hit = entries.get(key);
    let result = hit && Date.now() - hit.at < ttlMs() ? hit.result : undefined;
    if (!result) {
      result = new Promise((resolve, reject) => execute(resolve, reject));
      const mine = result;
      mine.catch(() => {
        if (entries.get(key)?.result === mine) entries.delete(key);
      });
      entries.set(key, { at: Date.now(), result });
      if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
    }
    return result.then(onFulfilled as never, onRejected as never);
  };
  return pending;
}
