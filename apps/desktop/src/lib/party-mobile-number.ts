const isNepalMobile = (digits: string) => /^9[678]\d{8}$/.test(digits);

export function normalizePartyMobileNumber(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;

  const compact = trimmed.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) {
    const digits = compact.slice(1);
    if (!/^[1-9]\d{6,14}$/.test(digits)) return null;
    if (digits.startsWith("977") && !isNepalMobile(digits.slice(3))) return null;
    return trimmed;
  }

  const nationalNumber = compact.startsWith("977") && compact.length > 10
    ? compact.slice(3)
    : compact;
  return isNepalMobile(nationalNumber) ? `+977 ${nationalNumber}` : null;
}
