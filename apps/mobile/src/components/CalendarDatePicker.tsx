import React, { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import NepaliDate from "nepali-date-converter";
import { localizeDigits } from "../preferences";

export type CalendarMode = "BS" | "AD";
export type PickerPalette = {
  ink: string; muted: string; pale: string; white: string; line: string; blue: string; blueSoft: string;
};

const pad = (value: number) => String(value).padStart(2, "0");
const ymd = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

function todayInCalendar(mode: CalendarMode) {
  const now = new Date();
  if (mode === "BS") {
    const bs = new NepaliDate(now).getBS();
    return { year: bs.year, month: bs.month, day: bs.date };
  }
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function toCalendarDate(value: string, mode: CalendarMode) {
  if (mode === "BS") {
    const date = new NepaliDate(new Date(`${value}T12:00:00.000Z`)).getBS();
    return { year: date.year, month: date.month, day: date.date };
  }
  const [year, month, day] = value.split("-").map(Number);
  return { year, month: month - 1, day };
}

function toAdString(date: { year: number; month: number; day: number }, mode: CalendarMode) {
  if (mode === "BS") {
    const ad = new NepaliDate(date.year, date.month, date.day).getAD();
    return ymd(ad.year, ad.month + 1, ad.date);
  }
  return ymd(date.year, date.month + 1, date.day);
}

function monthLength(year: number, month: number, mode: CalendarMode) {
  if (mode === "AD") return new Date(year, month + 1, 0).getDate();
  let length = 0;
  for (let day = 1; day <= 32; day += 1) {
    const candidate = new NepaliDate(year, month, day).getBS();
    if (candidate.year !== year || candidate.month !== month) break;
    length = day;
  }
  return length;
}

export function CalendarDatePicker({ value, calendar, palette, onChange, label = "Date", language = "en", devanagariDigits = false }: {
  value: string; calendar: CalendarMode; palette: PickerPalette; onChange: (adDate: string) => void; label?: string; language?: "en" | "ne"; devanagariDigits?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const initial = value ? toCalendarDate(value, calendar) : todayInCalendar(calendar);
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [visibleCalendar, setVisibleCalendar] = useState(calendar);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const openPicker = () => {
    const current = value ? toCalendarDate(value, calendar) : todayInCalendar(calendar);
    setVisibleCalendar(calendar); setYear(current.year); setMonth(current.month); setOpen(true);
  };
  const shiftMonth = (delta: number) => {
    if (visibleCalendar === "AD") {
      const date = new Date(year, month + delta, 1);
      setYear(date.getFullYear()); setMonth(date.getMonth());
      return;
    }
    let nextMonth = month + delta; let nextYear = year;
    if (nextMonth < 0) { nextMonth = 11; nextYear -= 1; }
    if (nextMonth > 11) { nextMonth = 0; nextYear += 1; }
    setYear(nextYear); setMonth(nextMonth);
  };
  const today = todayInCalendar(visibleCalendar);
  const dayOffset = visibleCalendar === "AD" ? new Date(year, month, 1).getDay() : new NepaliDate(year, month, 1).getDay();
  const days = monthLength(year, month, visibleCalendar);
  const monthName = visibleCalendar === "BS"
    ? new NepaliDate(year, month, 1).format("MMMM YYYY", language === "ne" ? "np" : "en")
    : new Date(year, month, 1).toLocaleDateString(language === "ne" ? "ne-NP" : "en", { month: "long", year: "numeric" });
  const displayValue = value
    ? calendar === "BS"
      ? new NepaliDate(new Date(`${value}T12:00:00.000Z`)).format("DD MMMM YYYY", language === "ne" ? "np" : "en")
      : new Date(`${value}T12:00:00.000Z`).toLocaleDateString(language === "ne" ? "ne-NP" : "en-NP", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
    : "Select date";
  const secondary = value
    ? calendar === "BS"
      ? new Date(`${value}T12:00:00.000Z`).toLocaleDateString(language === "ne" ? "ne-NP" : "en-NP", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
      : new NepaliDate(new Date(`${value}T12:00:00.000Z`)).format("DD MMMM YYYY", language === "ne" ? "np" : "en")
    : "";
  const weekdayLabels = language === "ne" ? ["आइत", "सोम", "मङ्गल", "बुध", "बिहि", "शुक्र", "शनि"] : visibleCalendar === "BS" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["S", "M", "T", "W", "T", "F", "S"];

  return <>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" onPress={openPicker} style={styles.field}>
      <View style={{ flex: 1 }}><Text style={styles.value}>{localizeDigits(displayValue, devanagariDigits)} <Text style={styles.calendarTag}>{calendar}</Text></Text>{!!secondary && <Text style={styles.secondary}>{localizeDigits(secondary, devanagariDigits)} · {calendar === "BS" ? "AD" : "BS"}</Text>}</View>
      <Text style={styles.icon}>▦</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.scrim}><View style={styles.sheet}>
        <View style={styles.top}><Text style={styles.title}>Choose a date</Text><Pressable accessibilityLabel="Close date picker" onPress={() => setOpen(false)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View>
        <View style={styles.switcher}>{(["BS", "AD"] as const).map((mode) => <Pressable key={mode} onPress={() => { const selected = value ? toCalendarDate(value, mode) : todayInCalendar(mode); setVisibleCalendar(mode); setYear(selected.year); setMonth(selected.month); }} style={[styles.modeButton, visibleCalendar === mode && styles.modeActive]}><Text style={[styles.modeText, visibleCalendar === mode && styles.modeTextActive]}>{mode === "BS" ? "Bikram Sambat" : "Gregorian"}</Text></Pressable>)}</View>
        <View style={styles.monthNav}><Pressable accessibilityLabel="Previous month" onPress={() => shiftMonth(-1)} style={styles.navButton}><Text style={styles.navText}>‹</Text></Pressable><Text style={styles.monthTitle}>{monthName}</Text><Pressable accessibilityLabel="Next month" onPress={() => shiftMonth(1)} style={styles.navButton}><Text style={styles.navText}>›</Text></Pressable></View>
        <View style={styles.grid}>{weekdayLabels.map((day, index) => <Text key={`${day}-${index}`} style={styles.weekday}>{day}</Text>)}{Array.from({ length: dayOffset }, (_, index) => <View key={`blank-${index}`} style={styles.day} />)}{Array.from({ length: days }, (_, index) => {
          const day = index + 1; const selected = value === toAdString({ year, month, day }, visibleCalendar); const isToday = year === today.year && month === today.month && day === today.day;
          return <Pressable key={day} onPress={() => { onChange(toAdString({ year, month, day }, visibleCalendar)); setOpen(false); }} style={[styles.day, selected && styles.daySelected, !selected && isToday && styles.dayToday]}><Text style={[styles.dayText, selected && styles.dayTextSelected]}>{localizeDigits(String(day), devanagariDigits)}</Text></Pressable>;
        })}</View>
        <Pressable style={styles.todayButton} onPress={() => { onChange(toAdString(today, visibleCalendar)); setOpen(false); }}><Text style={styles.todayText}>Today</Text></Pressable>
      </View></View>
    </Modal>
  </>;
}

function createStyles(c: PickerPalette) {
  return StyleSheet.create({
    label: { color: c.ink, fontSize: 14, fontWeight: "600", marginBottom: 7 },
    field: { minHeight: 50, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: c.line, backgroundColor: c.white, flexDirection: "row", alignItems: "center", gap: 10 },
    value: { color: c.ink, fontSize: 15, fontWeight: "600" }, calendarTag: { color: c.blue, fontSize: 12 }, secondary: { color: c.muted, fontSize: 12, marginTop: 3 }, icon: { color: c.blue, fontSize: 21 },
    scrim: { flex: 1, backgroundColor: "rgba(12,12,22,.52)", justifyContent: "center", padding: 18 },
    sheet: { borderRadius: 22, backgroundColor: c.white, padding: 17, maxWidth: 440, width: "100%", alignSelf: "center" },
    top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, title: { color: c.ink, fontSize: 20, fontWeight: "800" }, close: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.pale }, closeText: { color: c.muted, fontSize: 27, lineHeight: 30 },
    switcher: { flexDirection: "row", gap: 8, marginTop: 12 }, modeButton: { minHeight: 44, flex: 1, borderRadius: 10, backgroundColor: c.pale, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }, modeActive: { backgroundColor: c.blueSoft }, modeText: { color: c.muted, fontSize: 13, fontWeight: "600" }, modeTextActive: { color: c.blue, fontWeight: "800" },
    monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 9 }, navButton: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.pale, alignItems: "center", justifyContent: "center" }, navText: { color: c.ink, fontSize: 26 }, monthTitle: { color: c.ink, fontSize: 16, fontWeight: "800" },
    grid: { flexDirection: "row", flexWrap: "wrap" }, weekday: { width: "14.2857%", height: 35, textAlign: "center", textAlignVertical: "center", color: c.muted, fontSize: 12, fontWeight: "700" }, day: { width: "14.2857%", height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 }, dayText: { color: c.ink, fontSize: 14, fontWeight: "600" }, daySelected: { backgroundColor: c.blue }, dayToday: { borderWidth: 1, borderColor: c.blue }, dayTextSelected: { color: "#FFFFFF", fontWeight: "800" },
    todayButton: { minHeight: 46, marginTop: 10, borderRadius: 12, backgroundColor: c.blueSoft, alignItems: "center", justifyContent: "center" }, todayText: { color: c.blue, fontSize: 14, fontWeight: "800" },
  });
}
