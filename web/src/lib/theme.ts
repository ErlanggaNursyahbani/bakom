export type Theme = "light" | "dark";
export const THEME_COOKIE = "theme";

/** Dark is the default (command center); only an explicit "light" cookie switches. */
export function parseTheme(v: string | undefined): Theme {
  return v === "light" ? "light" : "dark";
}
