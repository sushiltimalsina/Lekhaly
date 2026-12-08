/** Returns the UTC instant immediately after a company-local accounting date. */
export function companyDateExclusiveCutoff(asOf: Date, timeZone: string): Date {
  if (!Number.isFinite(asOf.getTime())) throw new RangeError("Invalid as-of date");
  const dateParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(asOf);
  const part = (type: "year" | "month" | "day") => Number(dateParts.find((entry) => entry.type === type)?.value);
  const targetLocalMidnight = Date.UTC(part("year"), part("month") - 1, part("day") + 1);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  let candidate = targetLocalMidnight;
  for (let attempt = 0; attempt < 5; attempt++) {
    const localParts = formatter.formatToParts(new Date(candidate));
    const value = (type: "year" | "month" | "day" | "hour" | "minute" | "second") =>
      Number(localParts.find((entry) => entry.type === type)?.value);
    const representedLocalTime = Date.UTC(
      value("year"), value("month") - 1, value("day"),
      value("hour"), value("minute"), value("second")
    );
    const correction = targetLocalMidnight - representedLocalTime;
    if (correction === 0) return new Date(candidate);
    candidate += correction;
  }
  throw new RangeError(`Could not resolve a local date boundary for ${timeZone}`);
}
