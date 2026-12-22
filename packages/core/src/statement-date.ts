type DisplayLanguage = "en" | "ne";
type BikramSambatDate = {
  getDate: () => number;
  getYear: () => number;
  format: (pattern: string, language: "en" | "np") => string;
};

export function formatStatementAsOf(
  iso: string,
  language: DisplayLanguage,
  toBikramSambat?: (date: Date) => BikramSambatDate,
  devanagariDigits = language === "ne"
): string {
  const isoDay = iso.slice(0, 10);
  const date = new Date(`${isoDay}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDay;

  const nepali = language === "ne";
  let day = date.getUTCDate();
  let year = date.getUTCFullYear();
  let month = new Intl.DateTimeFormat(nepali ? "ne-NP" : "en-GB", { month: "long", timeZone: "UTC" }).format(date);
  if (toBikramSambat) {
    try {
      const localDate = new Date(0);
      localDate.setHours(12, 0, 0, 0);
      localDate.setFullYear(year, date.getUTCMonth(), day);
      const bs = toBikramSambat(localDate);
      month = bs.format("MMMM", nepali ? "np" : "en");
      day = bs.getDate();
      year = bs.getYear();
    } catch { /* Use the original Gregorian date when the BS converter is out of range. */ }
  }

  const digits = new Intl.NumberFormat("en", { useGrouping: false, numberingSystem: devanagariDigits ? "deva" : "latn" });
  if (nepali) return `मिति ${digits.format(day)} ${month} ${digits.format(year)} सम्म`;
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `As of ${digits.format(day)}${suffix} ${month} ${digits.format(year)}`;
}
