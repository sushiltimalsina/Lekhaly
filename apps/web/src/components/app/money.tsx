"use client";

import * as React from "react";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { Input } from "@lekhaly/ui";

export function formatMoney(
  value: number,
  opts?: { currency?: string; decimals?: number; symbol?: string; format?: string }
) {
  const currency = opts?.currency ?? "NPR";
  const decimals = opts?.decimals ?? 2;
  const symbol = opts?.symbol ?? "रु.";
  const format = opts?.format ?? "en-IN";

  if (value === undefined || value === null) return "—";
  const numValue = Number(value);
  if (!Number.isFinite(numValue)) return "—";

  const absValue = Math.abs(value);
  const isNegative = value < 0;

  // Nepal typically uses comma grouping similar to Indian system,
  // but JS Intl "en-IN" gives a good default for NPR formatting.
  const formatted = new Intl.NumberFormat(format, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absValue);

  const result = currency ? `${symbol} ${formatted}` : formatted;
  return isNegative ? `(${result})` : result;
}

export function MoneyText({
  value,
  className,
  currency,
  decimals,
  symbol,
}: {
  value: number;
  className?: string;
  currency?: string;
  decimals?: number;
  symbol?: string;
}) {
  const [mounted, setMounted] = React.useState(false);
  const [settings, setSettings] = React.useState(getCurrencySettings());

  React.useEffect(() => {
    setMounted(true);
    return subscribeUi((next) => {
      setSettings({
        currencyCode: next.currencyCode,
        currencySymbol: next.currencySymbol,
        numberFormat: next.numberFormat,
      });
    });
  }, []);

  // On server/first-render, usage of getCurrencySettings() is unsafe because it might return
  // client-specific values (from localStorage) on the first client pass, causing a mismatch
  // with the server which always uses defaults.
  // We explicitly hardcode the server defaults here to match `ui.ts`.
  const currentSettings = mounted ? settings : {
    currencyCode: "NPR",
    currencySymbol: "रु.",
    numberFormat: "en-IN",
  };

  return (
    <span className={["mono-numbers tabular-nums", className ?? ""].join(" ")}>
      {formatMoney(value, {
        currency,
        decimals,
        symbol: symbol ?? currentSettings.currencySymbol,
        format: currentSettings.numberFormat,
      })}
    </span>
  );
}

export function LedgerBalanceText({ value, className, symbol }: { value: number | string; className?: string; symbol?: string }) {
  const settings = useSettings();
  const amount = Number(value ?? 0);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const negative = safeAmount < 0;
  return (
    <span className={["inline-flex items-baseline gap-1 whitespace-nowrap", className ?? ""].join(" ")}>
      {settings.ledgerBalanceStyle === "brackets" && negative ? "(" : null}
      <MoneyText value={Math.abs(safeAmount)} currency={settings.ledgerShowCurrencySymbol ? undefined : ""} symbol={symbol} />
      {settings.ledgerBalanceStyle === "brackets" && negative ? ")" : null}
      {settings.ledgerBalanceStyle === "dr-cr" ? <span className="text-[0.8em] font-semibold opacity-70">{negative ? "Cr" : "Dr"}</span> : null}
    </span>
  );
}

type FormattedAmountInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
};

export const FormattedAmountInput = React.forwardRef<HTMLInputElement, FormattedAmountInputProps>(function FormattedAmountInput(
  { value, onChange, onFocus, onBlur, ...props }, ref
) {
  const [focused, setFocused] = React.useState(false);
  const [numberFormat, setNumberFormat] = React.useState(getCurrencySettings().numberFormat);
  React.useEffect(() => subscribeUi((next) => setNumberFormat(next.numberFormat)), []);
  const formatted = React.useMemo(() => {
    if (!value) return "";
    const amount = Number(value);
    return Number.isFinite(amount)
      ? new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
      : value;
  }, [value, numberFormat]);

  return <Input
    {...props}
    ref={ref}
    type="text"
    inputMode="decimal"
    value={focused ? value : formatted}
    onFocus={(event) => { setFocused(true); onFocus?.(event); }}
    onBlur={(event) => { setFocused(false); onBlur?.(event); }}
    onChange={(event) => {
      const ungrouped = event.target.value.replace(/,/g, "").replace(/[^\d.]/g, "");
      const decimalAt = ungrouped.indexOf(".");
      const normalized = decimalAt < 0 ? ungrouped : `${ungrouped.slice(0, decimalAt)}.${ungrouped.slice(decimalAt + 1).replace(/\./g, "")}`;
      onChange(normalized);
    }}
  />;
});

export function MoneyInput({
  value,
  onChange,
  placeholder,
  className,
  disabled,
}: {
  value: number | "";
  onChange: (val: number | "") => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [raw, setRaw] = React.useState<string>(value === "" ? "" : String(value));

  React.useEffect(() => {
    setRaw(value === "" ? "" : String(value));
  }, [value]);

  return (
    <input
      disabled={disabled}
      value={raw}
      inputMode="decimal"
      placeholder={placeholder ?? "0.00"}
      onChange={(e) => {
        const next = e.target.value;
        setRaw(next);

        if (next.trim() === "") return onChange("");
        const n = Number(next);
        if (Number.isFinite(n)) onChange(n);
      }}
      className={[
        "w-full rounded-xl border bg-background px-3 py-2 text-right text-sm outline-none",
        "focus:ring-2 focus:ring-primary/20",
        "disabled:cursor-not-allowed disabled:opacity-60",
        className ?? "",
      ].join(" ")}
    />
  );
}
