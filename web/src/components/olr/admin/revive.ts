// Exactly what JSON.stringify makes of a Date (toISOString). A plain string in this form round-trips unchanged.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** A payload (Json<T>) with its Dates back (the shared views take the loaders' types, as the server pages pass them). */
export function revive<T>(json: unknown): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return ISO.test(v) ? new Date(v) : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(json) as T;
}
