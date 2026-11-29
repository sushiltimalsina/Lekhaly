import { openDatabaseAsync } from "expo-sqlite";

export type ThemePreference = "system" | "light" | "dark";
export type LanguagePreference = "en" | "ne";
export type CalendarPreference = "BS" | "AD";

export type AppPreferences = {
  theme: ThemePreference;
  language: LanguagePreference;
  calendar: CalendarPreference;
  devanagariDigits: boolean;
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: "system",
  language: "en",
  calendar: "BS",
  devanagariDigits: false,
};

const database = openDatabaseAsync("lekhaly-mobile.db");

export async function loadPreferences(): Promise<AppPreferences> {
  const db = await database;
  await db.execAsync("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_meta WHERE key = 'app_preferences'");
  if (!row) return DEFAULT_PREFERENCES;
  try {
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(row.value) } as AppPreferences;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(preferences: AppPreferences) {
  const db = await database;
  await db.execAsync("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
  await db.runAsync(
    "INSERT INTO app_meta(key, value) VALUES ('app_preferences', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    JSON.stringify(preferences),
  );
}

const messages = {
  en: {
    settings: "Appearance & regional settings",
    theme: "Theme",
    system: "System",
    light: "Light",
    dark: "Dark",
    language: "Language",
    english: "English",
    nepali: "नेपाली",
    calendar: "Default calendar",
    bs: "Bikram Sambat",
    ad: "Gregorian",
    digits: "Devanagari digits",
    digitsHint: "Use Nepali numerals for dates and amounts",
  },
  ne: {
    settings: "रूप र क्षेत्रीय सेटिङहरू",
    theme: "थिम",
    system: "प्रणाली",
    light: "उज्यालो",
    dark: "गाढा",
    language: "भाषा",
    english: "अंग्रेजी",
    nepali: "नेपाली",
    calendar: "पूर्वनिर्धारित पात्रो",
    bs: "विक्रम संवत्",
    ad: "ग्रेगोरियन",
    digits: "देवनागरी अंक",
    digitsHint: "मिति र रकम नेपाली अंकमा देखाउनुहोस्",
  },
} as const;

export function translate(language: LanguagePreference, key: keyof typeof messages.en) {
  return messages[language][key];
}

export function resolveTheme(theme: ThemePreference, systemIsDark: boolean): "light" | "dark" {
  return theme === "system" ? (systemIsDark ? "dark" : "light") : theme;
}

export function localizeDigits(value: string, enabled: boolean) {
  if (!enabled) return value;
  return value.replace(/[0-9]/g, (digit) => "०१२३४५६७८९"[Number(digit)]);
}
