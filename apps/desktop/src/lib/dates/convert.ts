import NepaliDate from "nepali-date-converter";

const DATE_RE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/;

function pad2(n: number | string) {
  return String(n).padStart(2, "0");
}

function normalizeMonth(month: number) {
  if (Number.isFinite(month) && month >= 0 && month <= 11) return month + 1;
  return month;
}

function makeAdIso(yearText: string, monthText: string, dayText: string) {
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return "";

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return "";
  }

  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeAdDate(input: string) {
  const raw = input.trim();
  if (/^\d{8}$/.test(raw)) {
    const ymd = makeAdIso(raw.slice(0, 4), raw.slice(4, 6), raw.slice(6, 8));
    return ymd || makeAdIso(raw.slice(4, 8), raw.slice(2, 4), raw.slice(0, 2));
  }

  const parts = raw.match(/^(\d{1,4})(?:[./-]|\s+)(\d{1,2})(?:[./-]|\s+)(\d{1,4})$/);
  if (!parts) return "";
  const [, first, second, third] = parts;
  if (first.length === 4) return makeAdIso(first, second, third);
  if (third.length === 4) return makeAdIso(third, second, first);
  return "";
}

function normalizeBs(input: string) {
  const raw = input.trim().slice(0, 10).replace(/\//g, "-").replace(/\./g, "-");
  if (!DATE_RE.test(raw)) return "";
  const parts = raw.split("-");
  if (parts.length !== 3) return "";
  const [a, b, c] = parts;
  if (a.length === 4) {
    return `${a}-${pad2(b)}-${pad2(c)}`;
  }
  if (c.length === 4) {
    return `${c}-${pad2(b)}-${pad2(a)}`;
  }
  return "";
}

export function adToBs(adIso: string): string {
  const normalized = normalizeAdDate(adIso || "");
  if (!normalized) {
    throw new Error("Invalid AD date format");
  }
  const ad = new Date(`${normalized}T00:00:00Z`);
  if (Number.isNaN(ad.getTime())) {
    throw new Error("Invalid AD date value");
  }
  const bs = NepaliDate.fromAD(ad).getBS();
  return `${bs.year}-${pad2(normalizeMonth(bs.month))}-${pad2(bs.date)}`;
}

export function bsToAd(bs: string): string {
  const normalized = normalizeBs(bs || "");
  if (!normalized) {
    throw new Error("Invalid BS date format");
  }
  const ad = new NepaliDate(normalized).getAD();
  return `${ad.year}-${pad2(normalizeMonth(ad.month))}-${pad2(ad.date)}`;
}
