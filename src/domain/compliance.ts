export function daysUntil(dateValue: string, today = new Date()): number {
  const target = new Date(`${dateValue}T00:00:00Z`);
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((target.getTime() - start) / 86_400_000);
}

export function expiryLabel(expiryDate: string | null, windowDays: number, today = new Date()): string {
  if (!expiryDate) return "—";
  const days = daysUntil(expiryDate, today);
  if (days < 0) return "Expired";
  if (days <= windowDays) return "Expiring";
  return "Active";
}

export function formatDisplayDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00Z`);
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
