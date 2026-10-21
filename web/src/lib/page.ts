/** Prop types for App Router pages (Next 16: params/searchParams are Promises). */
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export type Params<K extends string = string> = Promise<Record<K, string>>;

export interface PageProps<K extends string = never> {
  params: Params<K>;
  searchParams: SearchParams;
}

/** First value of a search param. */
export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
