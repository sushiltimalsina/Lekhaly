export function normalizePartyMobileNumber(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const compact = trimmed.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) {
    const digits = compact.slice(1);
    return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
  }
  const digits = compact.startsWith("977") ? compact : `977${compact.replace(/^0/, "")}`;
  return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
}
