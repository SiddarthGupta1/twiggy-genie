import { compare, hash } from "bcryptjs";

const COST = 11;
/** bcrypt ignores everything past 72 bytes, so longer passwords are refused, not truncated. */
export const MAX_PASSWORD_BYTES = 72;

/** Compared against when no account exists, so response time doesn't reveal which emails do. */
const DUMMY_HASH = hash("no account has this password", COST);

export function hashPassword(password: string): Promise<string> {
  return hash(password, COST);
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  const matches = await compare(password, stored ?? (await DUMMY_HASH));
  return matches && Boolean(stored);
}
