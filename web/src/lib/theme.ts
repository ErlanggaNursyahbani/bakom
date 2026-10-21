export type Theme = "light" | "dark";
export const THEME_COOKIE = "theme";

/** Light is the default; only an explicit "dark" cookie switches. */
export function parseTheme(v: string | undefined): Theme {
  return v === "dark" ? "dark" : "light";
}
