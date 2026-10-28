import { randomInt } from "node:crypto";

// Server-only (node:crypto); kept out of ./rules so client components can import the tier rules.

// No look-alike characters (0/O, 1/l/I) so a temporary password can be read out or typed from a screen.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGIT = "23456789";
const SYMBOL = "!@#$%*?-_";
const ALL = LOWER + UPPER + DIGIT + SYMBOL;

/** Random temporary password that satisfies passwordProblem(): all four classes, CSPRNG. */
export function generateTempPassword(length = 16): string {
  if (length < 12) throw new Error("Panjang kata sandi sementara minimal 12");
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGIT), pick(SYMBOL)];
  while (chars.length < length) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
