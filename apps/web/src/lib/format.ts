/** utc formats an instant as "2026-12-03 15:56:04 UTC"; the API returns RFC 3339 instead. */
export function utc(date: Date): string {
  return `${date.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}
