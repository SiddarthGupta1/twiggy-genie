/**
 * Where to go after logging in. Only a group order link is accepted, so a crafted login link
 * can't send someone to another website.
 */
export function safeNextPath(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && /^\/group\/[\w-]{1,40}$/.test(value) ? value : undefined;
}
