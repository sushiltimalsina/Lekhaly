"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
    ChevronDown,
    Filter,
    Search,
    X,
    Plus,
    ChevronRight,
    Settings2,
    Eye,
    EyeOff,
    Check,
    RotateCcw,
    SlidersHorizontal,
    Calendar as CalendarIcon,
    CalendarDays,
    CalendarRange,
    Clock3,
    History,
    CalendarPlus
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, Input } from "@lekhaly/ui";
import { DualDateInput } from "@/components/app/dual-date-input";
import { adToBs } from "@/lib/dates/convert";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@lekhaly/ui";
import { DATE_RANGE_LABELS, DATE_RANGE_ORDER, DateRangeKey, getDateRange } from "@/lib/dates/ranges";
import { motion, AnimatePresence } from "framer-motion";
import { useDateFormat } from "@/lib/date-format";
import {
    AdvancedFilterBarProps,
    FilterBarConfig,
    FilterOptionDef,
    ColumnOptionDef,
    FilterValueState
} from "./filters/types";
import { getThemeClasses } from "./filters/theme-utils";

export type {
    FilterOptionDef as FilterOption,
    ColumnOptionDef as ColumnOption,
    FilterBarConfig,
    FilterValueState,
    AdvancedFilterBarProps
};

export default function AdvancedFilterBar(props: AdvancedFilterBarProps) {
    const { dateFormat } = useDateFormat();

    // 1. Resolve Config (Declarative config prop OR fallback to legacy flat props)
    const isLegacy = !props.config;
    const legacyFilterOptions = (props.filterOptions || []) as FilterOptionDef[];
    const legacyColumnOptions = (props.columnOptions || []) as ColumnOptionDef[];

    const config: FilterBarConfig = React.useMemo(() => {
        if (props.config) return props.config;
        return {
            search: {
                enabled: !!(props.onSearch || props.searchValue !== undefined || props.initialSearch !== undefined),
                placeholder: "Search...",
            },
            dateRange: {
                enabled: true,
                defaultRange: props.defaultRange || "this_year",
                allowCustom: true,
                allowComparison: props.showComparison ?? false,
            },
            filters: legacyFilterOptions,
            columns: legacyColumnOptions,
            theme: {
                accentColor: "indigo",
                density: "comfortable",
            }
        };
    }, [props.config, props.onSearch, props.searchValue, props.initialSearch, props.defaultRange, props.showComparison, legacyFilterOptions, legacyColumnOptions]);

    const theme = getThemeClasses(config.theme?.accentColor || "indigo");
    const defaultRangeKey = config.dateRange?.defaultRange || "this_year";
    const dateRangeLabel = (key: DateRangeKey) => config.dateRange?.rangeLabels?.[key] || DATE_RANGE_LABELS[key];

    // 2. State Management
    const [internalSearch, setInternalSearch] = React.useState(props.initialSearch || "");
    const searchValue = props.searchValue !== undefined ? props.searchValue : internalSearch;

    const [activeDateRange, setActiveDateRange] = React.useState<DateRangeKey>(defaultRangeKey);
    const [selectedFilters, setSelectedFilters] = React.useState<Record<string, any>>(config.defaultValues || {});
    const [optionSearch, setOptionSearch] = React.useState<Record<string, string>>({});
    const [remoteOptions, setRemoteOptions] = React.useState<Record<string, FilterOptionDef["options"]>>({});
    const optionSearchRequestRef = React.useRef<Record<string, number>>({});
    const [isCustomDateOpen, setIsCustomDateOpen] = React.useState(false);
    const [isFilterBackdropOpen, setIsFilterBackdropOpen] = React.useState(false);
    const [compareEnabled, setCompareEnabled] = React.useState(false);
    const customRangeOpenRef = React.useRef(false);
    const startDateRef = React.useRef<HTMLInputElement | null>(null);
    const endDateRef = React.useRef<HTMLInputElement | null>(null);
    const customStartInputRef = React.useRef<HTMLInputElement | null>(null);
    const customEndInputRef = React.useRef<HTMLInputElement | null>(null);
    const dateTriggerRef = React.useRef<HTMLButtonElement | null>(null);
    const [datePanelStyle, setDatePanelStyle] = React.useState<React.CSSProperties>({
        position: "fixed", top: -9999, left: -9999, zIndex: 99999, opacity: 0,
    });

    React.useEffect(() => {
        if (!isCustomDateOpen) return;
        const btn = dateTriggerRef.current;
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const panelWidth = 480;
        const left = Math.max(8, Math.min(window.innerWidth - panelWidth - 8, rect.left));
        setDatePanelStyle({
            position: "fixed",
            top: rect.bottom + 10,
            left,
            zIndex: 99999,
        });
    }, [isCustomDateOpen]);

    // Initial column visibility
    const defaultColumns = React.useMemo(() => {
        const cols = config.columns || [];
        return cols.filter(c => c.defaultVisible !== false).map(c => c.key);
    }, [config.columns]);

    const [visibleColumns, setVisibleColumns] = React.useState<string[]>(defaultColumns);

    // Temp custom range state
    const [tempCustomRange, setTempCustomRange] = React.useState<{ from: string, to: string }>({
        from: "",
        to: ""
    });
    const customRangeInvalid = !tempCustomRange.from || !tempCustomRange.to || tempCustomRange.from > tempCustomRange.to;

    // Notify parent helper
    const notifyChange = React.useCallback((
        filters: Record<string, any>,
        rangeKey: DateRangeKey,
        compare: boolean,
        cols: string[],
        searchVal: string
    ) => {
        const range = rangeKey === "custom"
            ? {
                from: tempCustomRange.from ? new Date(`${tempCustomRange.from}T00:00:00`) : null,
                to: tempCustomRange.to ? new Date(`${tempCustomRange.to}T23:59:59.999`) : null,
            }
            : getDateRange(rangeKey, dateFormat);
        const statePayload: FilterValueState = {
            search: searchVal,
            dateRange: { ...range, key: rangeKey },
            compare,
            filters,
            visibleColumns: cols,
        };

        // Modern API callback
        props.onChange?.(statePayload);

        // Legacy API callback
        props.onFilterChange?.({
            ...filters,
            dateRange: range,
            compare,
            search: searchVal,
        });
    }, [dateFormat, props.onChange, props.onFilterChange, tempCustomRange.from, tempCustomRange.to]);

    // Initial load sync
    React.useEffect(() => {
        setActiveDateRange(defaultRangeKey);
        notifyChange(selectedFilters, defaultRangeKey, compareEnabled, visibleColumns, searchValue);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [defaultRangeKey]);

    // Handlers
    const handleSearchChange = (val: string) => {
        setInternalSearch(val);
        props.onSearch?.(val);
        notifyChange(selectedFilters, activeDateRange, compareEnabled, visibleColumns, val);
    };

    const handleDateRangeSelect = (key: DateRangeKey) => {
        if (key === "custom") {
            setTempCustomRange({ from: "", to: "" });
            setIsCustomDateOpen(true);
            return;
        }
        setIsCustomDateOpen(false);
        setActiveDateRange(key);
        notifyChange(selectedFilters, key, compareEnabled, visibleColumns, searchValue);
    };

    const handleCompareToggle = () => {
        const next = !compareEnabled;
        setCompareEnabled(next);
        props.onComparisonChange?.(next);
        notifyChange(selectedFilters, activeDateRange, next, visibleColumns, searchValue);
    };

    const handleApplyCustomRange = () => {
        customRangeOpenRef.current = false;
        setActiveDateRange("custom");
        notifyChange(selectedFilters, "custom", compareEnabled, visibleColumns, searchValue);
        setIsCustomDateOpen(false);
    };

    React.useEffect(() => {
        if (isCustomDateOpen) {
            const timeoutId = window.setTimeout(() => {
                customStartInputRef.current?.focus();
            }, 60);
            return () => window.clearTimeout(timeoutId);
        }
    }, [isCustomDateOpen]);

    const handleFilterSelect = (key: string, value: any) => {
        const current = selectedFilters[key] || [];
        const filterDef = (config.filters || []).find(f => f.key === key);
        const isSingleSelect = filterDef?.type === "select" || filterDef?.multiple === false;

        let updated: any;
        if (isSingleSelect) {
            updated = Array.isArray(current) && current.includes(value) ? [] : [value];
        } else if (Array.isArray(current)) {
            updated = current.includes(value)
                ? current.filter(v => v !== value)
                : [...current, value];
        } else {
            updated = [value];
        }

        const newFilters = { ...selectedFilters, [key]: updated };
        setSelectedFilters(newFilters);
        notifyChange(newFilters, activeDateRange, compareEnabled, visibleColumns, searchValue);
    };

    const handleRangeAmountChange = (key: string, field: "min" | "max", value: string) => {
        const current = selectedFilters[key] || { min: "", max: "" };
        const updated = { ...current, [field]: value };
        const newFilters = { ...selectedFilters, [key]: updated };
        setSelectedFilters(newFilters);
        notifyChange(newFilters, activeDateRange, compareEnabled, visibleColumns, searchValue);
    };

    const handleToggleColumn = (key: string) => {
        const colDef = (config.columns || []).find(c => c.key === key);
        if (colDef?.locked) return; // Cannot toggle locked columns

        const next = visibleColumns.includes(key)
            ? visibleColumns.filter(c => c !== key)
            : [...visibleColumns, key];
        setVisibleColumns(next);
        props.onVisibleColumnsChange?.(next);
        notifyChange(selectedFilters, activeDateRange, compareEnabled, next, searchValue);
    };

    const handleResetColumns = () => {
        setVisibleColumns(defaultColumns);
        props.onVisibleColumnsChange?.(defaultColumns);
        notifyChange(selectedFilters, activeDateRange, compareEnabled, defaultColumns, searchValue);
    };

    const removeFilterItem = (key: string, value?: string) => {
        const newFilters = { ...selectedFilters };
        if (value && Array.isArray(newFilters[key])) {
            newFilters[key] = newFilters[key].filter((v: string) => v !== value);
            if (newFilters[key].length === 0) delete newFilters[key];
        } else {
            delete newFilters[key];
        }
        setSelectedFilters(newFilters);
        notifyChange(newFilters, activeDateRange, compareEnabled, visibleColumns, searchValue);
    };

    const handleClearAll = () => {
        const defaults = config.defaultValues || {};
        setSelectedFilters(defaults);
        setActiveDateRange(defaultRangeKey);
        setInternalSearch("");
        props.onSearch?.("");
        notifyChange(defaults, defaultRangeKey, compareEnabled, visibleColumns, "");
    };

    // Filter categorization: Primary vs Secondary ("More Filters")
    const allFilters = config.filters || [];
    const primaryFilters = allFilters.filter(f => f.priority !== "secondary");
    const secondaryFilters = allFilters.filter(f => f.priority === "secondary");

    // Count active filters
    const activeFilterCount = Object.entries(selectedFilters).reduce((acc, [_, val]) => {
        if (!val) return acc;
        if (Array.isArray(val)) return acc + val.length;
        if (typeof val === "object" && (val.min || val.max)) return acc + 1;
        return acc + 1;
    }, 0);

    const isSearchEnabled = config.search?.enabled !== false;
    const isDateEnabled = config.dateRange?.enabled !== false;

    const formatDateLabel = React.useCallback((value: Date | null) => {
        if (!value) return "â€”";
        const adValue = value.toISOString().slice(0, 10);
        return dateFormat === "bs" ? adToBs(adValue) : adValue;
    }, [dateFormat]);

    const activeRangeSummary = React.useMemo(() => {
        const selectedRange = activeDateRange === "custom"
            ? {
                from: tempCustomRange.from ? new Date(`${tempCustomRange.from}T00:00:00`) : null,
                to: tempCustomRange.to ? new Date(`${tempCustomRange.to}T23:59:59.999`) : null,
            }
            : getDateRange(activeDateRange, dateFormat);

        const from = formatDateLabel(selectedRange.from);
        const to = formatDateLabel(selectedRange.to);
        return `${from} to ${to}`;
    }, [activeDateRange, dateFormat, formatDateLabel, tempCustomRange.from, tempCustomRange.to]);

    return (
        <>
            {isFilterBackdropOpen && (
                <div className="fixed inset-0 z-40 bg-slate-900/15 backdrop-blur-[2px] transition-all duration-200" />
            )}
            <div className={cn("flex flex-col gap-3 p-3.5 bg-white dark:bg-slate-900 rounded-[24px] border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all relative z-50", props.className)}>
            <div className="flex flex-wrap items-center gap-2.5">
                {/* 1. Search Input */}
                {isSearchEnabled && (
                    <div className={cn("group relative flex-1", props.filterPanelContent ? "min-w-[min(100%,240px)] md:max-w-lg" : "min-w-[240px] max-w-md")}>
                        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                        <Input
                            placeholder={config.search?.placeholder || "Search..."}
                            value={searchValue}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            className={cn(
                                "pl-10 pr-8 h-9 text-xs rounded-xl bg-slate-50/70 border-slate-200/80 hover:border-slate-300 focus:border-indigo-500 transition-all dark:bg-slate-800/40 dark:border-slate-700/80",
                                theme.borderFocus
                            )}
                        />
                        {searchValue ? (
                            <button
                                type="button"
                                aria-label="Clear search"
                                onClick={() => handleSearchChange("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        ) : null}
                    </div>
                )}

                {/* 2. Date Range Filter */}
                {isDateEnabled && (() => {
                    const QUICK_RANGES: { key: DateRangeKey; icon: React.ElementType; desc: string }[] = [
                        { key: "today",         icon: CalendarDays,  desc: "Just today" },
                        { key: "this_week",     icon: Clock3,        desc: "Sunday through today" },
                        { key: "this_month",    icon: CalendarRange, desc: "First day through today" },
                        { key: "this_year",     icon: CalendarIcon,  desc: "Fiscal year" },
                        { key: "previous_year", icon: History,       desc: "Last fiscal year" },
                    ];

                    return (
                        <div className="relative">
                            {/* Trigger button */}
                            <button
                                ref={dateTriggerRef}
                                type="button"
                                onClick={() => {
                                    setIsCustomDateOpen((v) => !v);
                                    setIsFilterBackdropOpen((v) => !v);
                                }}
                                className={cn(
                                    "flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-bold transition-all select-none",
                                    isCustomDateOpen
                                        ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-500/30"
                                        : "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300"
                                )}
                            >
                                <CalendarIcon className={cn("h-3.5 w-3.5", isCustomDateOpen ? "text-white" : "text-slate-400")} />
                                <span className={cn("text-[10px] font-bold uppercase tracking-wider mr-0.5", isCustomDateOpen ? "text-blue-100" : "text-slate-400")}>Date:</span>
                                {activeDateRange === "custom" ? "Custom Range" : dateRangeLabel(activeDateRange)}
                                <ChevronDown className={cn("h-3 w-3 transition-transform", isCustomDateOpen ? "rotate-180 text-white" : "text-slate-400")} />
                            </button>

                            {/* Panel rendered via portal to escape stacking contexts */}
                                                        {typeof document !== "undefined" && createPortal(
                                <AnimatePresence>
                                    {isCustomDateOpen && (
                                        <>
                                        <div
                                            className="fixed inset-0"
                                            style={{ zIndex: 99998 }}
                                            onClick={() => { setIsCustomDateOpen(false); setIsFilterBackdropOpen(false); }}
                                        />
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0.97, y: 8 }}
                                            animate={{ opacity: 1, scale: 1, y: 0 }}
                                            exit={{ opacity: 0, scale: 0.97, y: 8 }}
                                            transition={{ duration: 0.15, ease: "easeOut" }}
                                            className="flex overflow-hidden rounded-[20px] border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 min-w-[200px]"
                                            onMouseDown={(event) => event.stopPropagation()}
                                            onClick={(event) => event.stopPropagation()}
                                            style={{ ...datePanelStyle, boxShadow: "0 0 0 1px rgba(99,102,241,0.08), 0 20px 60px rgba(15,23,42,0.18)" }}
                                        >
                                            {/* Left: list */}
                                            <div className="w-48 flex flex-col py-2">
                                                <div className="px-4 pb-2 pt-1">
                                                    <span className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-400 dark:text-slate-500">Quick Select</span>
                                                </div>

                                                <div className="flex flex-col gap-0.5 px-2">
                                                    {QUICK_RANGES.map(({ key, icon: RangeIcon, desc }) => {
                                                        const isActive = activeDateRange === key;
                                                        return (
                                                            <button
                                                                key={key}
                                                                type="button"
                                                                onClick={() => {
                                                                    handleDateRangeSelect(key);
                                                                    setIsCustomDateOpen(false);
                                                                    setIsFilterBackdropOpen(false);
                                                                }}
                                                                className={cn(
                                                                    "group flex items-center gap-3 w-full rounded-xl px-3 py-2.5 text-left transition-all",
                                                                    isActive
                                                                        ? "bg-blue-600 text-white shadow-sm shadow-blue-500/30"
                                                                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                                                )}
                                                            >
                                                                <RangeIcon className={cn("h-4 w-4 shrink-0", isActive ? "text-blue-200" : "text-slate-300 dark:text-slate-600 group-hover:text-blue-400")} />
                                                                <div className="flex flex-col items-start min-w-0">
                                                                    <span className="text-[12px] font-bold leading-tight">{dateRangeLabel(key)}</span>
                                                                    <span className={cn("text-[9px] leading-tight mt-0.5", isActive ? "text-blue-200" : "text-slate-400 dark:text-slate-500")}>{desc}</span>
                                                                </div>
                                                                {isActive && <Check className="h-3 w-3 ml-auto shrink-0 text-white" />}
                                                            </button>
                                                        );
                                                    })}

                                                    {/* Custom Range */}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setTempCustomRange({ from: "", to: "" });
                                                            setActiveDateRange("custom");
                                                        }}
                                                        className={cn(
                                                            "group flex items-center gap-3 w-full rounded-xl px-3 py-2.5 text-left transition-all mt-0.5 border",
                                                            activeDateRange === "custom"
                                                                ? "bg-blue-600 border-blue-600 text-white shadow-sm shadow-blue-500/30"
                                                                : "border-dashed border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-300 hover:bg-blue-50/50 dark:hover:bg-blue-950/20"
                                                        )}
                                                    >
                                                        <CalendarPlus className={cn("h-4 w-4 shrink-0", activeDateRange === "custom" ? "text-blue-200" : "text-slate-300 dark:text-slate-600 group-hover:text-blue-400")} />
                                                        <div className="flex flex-col items-start min-w-0">
                                                            <span className="text-[12px] font-bold leading-tight">Custom Range</span>
                                                            <span className={cn("text-[9px] leading-tight mt-0.5", activeDateRange === "custom" ? "text-blue-200" : "text-slate-400 dark:text-slate-500")}>Pick any dates</span>
                                                        </div>
                                                        {activeDateRange === "custom" && <Check className="h-3 w-3 ml-auto shrink-0 text-white" />}
                                                    </button>
                                                </div>

                                                <div className="mx-4 my-2 border-t border-slate-100 dark:border-slate-800" />

                                                {/* Reset to Default */}
                                                <div className="px-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setActiveDateRange(defaultRangeKey);
                                                            setTempCustomRange({ from: "", to: "" });
                                                            notifyChange(selectedFilters, defaultRangeKey, compareEnabled, visibleColumns, searchValue);
                                                            setIsCustomDateOpen(false);
                                                            setIsFilterBackdropOpen(false);
                                                        }}
                                                        className="flex items-center gap-2.5 w-full rounded-xl px-3 py-2.5 text-left transition-all bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/50 hover:border-amber-300 dark:hover:border-amber-700 group"
                                                    >
                                                        <RotateCcw className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:-rotate-45" />
                                                        <div className="flex flex-col items-start min-w-0">
                                                            <span className="text-[12px] font-bold leading-tight">Reset to Default</span>
                                                            <span className="text-[9px] leading-tight mt-0.5 text-amber-500 dark:text-amber-500">{DATE_RANGE_LABELS[defaultRangeKey]}</span>
                                                        </div>
                                                    </button>
                                                </div>
                                                <div className="h-2" />
                                            </div>

                                            {/* Right: custom date inputs */}
                                            {activeDateRange === "custom" && (
                                                <div className="border-l border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/60 dark:bg-slate-800/30">
                                                    <div className="px-5 pt-4 pb-2">
                                                        <span className="text-[9px] font-black uppercase tracking-[0.25em] text-slate-400 dark:text-slate-500">Custom Date Range</span>
                                                    </div>
                                                    <div className="flex items-start gap-3 px-5 pb-4">
                                                        <div className="flex-1 min-w-[140px]">
                                                            <DualDateInput
                                                                ref={customStartInputRef}
                                                                label="From Date"
                                                                value={{
                                                                    ad: tempCustomRange.from,
                                                                    bs: tempCustomRange.from ? adToBs(tempCustomRange.from) : ""
                                                                }}
                                                                autoFocus={true}
                                                                defaultTodayOnEnter={false}
                                                                onChange={(next) => setTempCustomRange(prev => ({ ...prev, from: next.ad }))}
                                                                onEnterNext={() => customEndInputRef.current?.focus()}
                                                                accentColor="bg-blue-600"
                                                                popupZIndex={199999}
                                                            />
                                                        </div>
                                                        <div className="pt-7 text-slate-300 dark:text-slate-600">
                                                            <ChevronRight className="h-4 w-4" />
                                                        </div>
                                                        <div className="flex-1 min-w-[140px]">
                                                            <DualDateInput
                                                                ref={customEndInputRef}
                                                                label="To Date"
                                                                value={{
                                                                    ad: tempCustomRange.to,
                                                                    bs: tempCustomRange.to ? adToBs(tempCustomRange.to) : ""
                                                                }}
                                                                onChange={(next) => setTempCustomRange(prev => ({ ...prev, to: next.ad }))}
                                                                accentColor="bg-blue-600"
                                                                popupZIndex={199999}
                                                            />
                                                        </div>
                                                    </div>

                                                    <div className="mt-auto px-5 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => { setIsCustomDateOpen(false); setIsFilterBackdropOpen(false); }}
                                                            className="px-4 h-8 text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 uppercase tracking-wider"
                                                        >
                                                            Cancel
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={customRangeInvalid}
                                                            onClick={() => {
                                                                handleApplyCustomRange();
                                                                setIsCustomDateOpen(false);
                                                                setIsFilterBackdropOpen(false);
                                                            }}
                                                            className={cn("px-6 h-8 rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50", theme.buttonPrimary)}
                                                        >
                                                            Apply Range
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </motion.div>
                                    </>
                                    )}
                                </AnimatePresence>,
                                document.body
                            )}
                        </div>
                    );
                })()}

                {/* 3. Date Comparison Toggle */}
                {config.dateRange?.allowComparison && (
                    <button
                        type="button"
                        onClick={handleCompareToggle}
                        className={cn(
                            "flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all select-none",
                            compareEnabled
                                ? theme.badgeBg
                                : "bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80 text-slate-500 hover:border-slate-300"
                        )}
                    >
                        <div className={cn("h-2.5 w-2.5 rounded-full border border-current flex items-center justify-center", compareEnabled ? "bg-indigo-600" : "bg-transparent")} />
                        <span>Compare Prev Year</span>
                    </button>
                )}

                {/* 4. Primary Dynamic Filters */}
                {primaryFilters.map((filter) => (
                    <div key={filter.key} className="flex items-center gap-1.5 px-3 h-9 bg-slate-50/80 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700/80 hover:border-indigo-300 transition-all">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{filter.label}:</span>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-indigo-600 outline-none max-w-[140px] truncate">
                                    {(() => {
                                        const val = selectedFilters[filter.key];
                                        if (!val || (Array.isArray(val) && val.length === 0)) return "All";
                                        if (Array.isArray(val)) {
                                            if (val.length === 1) {
                                                const opt = filter.options?.find(o => o.value === val[0]);
                                                return opt ? opt.label : val[0];
                                            }
                                            return `${val.length} Selected`;
                                        }
                                        const opt = filter.options?.find(o => o.value === val);
                                        return opt ? opt.label : String(val);
                                    })()}
                                    <ChevronDown className="h-3 w-3 text-slate-400" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent className="w-64 max-h-[340px] overflow-y-auto">
                                {filter.searchable && <div className="sticky top-0 z-10 border-b border-border bg-popover p-2"><Input autoFocus placeholder={`Search ${filter.label.toLowerCase()}...`} value={optionSearch[filter.key] ?? ""} onChange={(event) => { const query = event.target.value; setOptionSearch((current) => ({ ...current, [filter.key]: query })); if (filter.searchOptions) { const requestId = (optionSearchRequestRef.current[filter.key] ?? 0) + 1; optionSearchRequestRef.current[filter.key] = requestId; if (!query.trim()) setRemoteOptions((current) => ({ ...current, [filter.key]: filter.options ?? [] })); else void filter.searchOptions(query).then((options) => { if (optionSearchRequestRef.current[filter.key] === requestId) setRemoteOptions((current) => ({ ...current, [filter.key]: options })); }).catch(() => { if (optionSearchRequestRef.current[filter.key] === requestId) setRemoteOptions((current) => ({ ...current, [filter.key]: [] })); }); } }} className="h-8 text-xs" /></div>}
                                {(remoteOptions[filter.key] ?? filter.options ?? []).filter((option) => !filter.searchable || Boolean(filter.searchOptions) || option.label.toLocaleLowerCase().includes((optionSearch[filter.key] ?? "").trim().toLocaleLowerCase())).map((opt) => {
                                    const isSelected = Array.isArray(selectedFilters[filter.key])
                                        ? selectedFilters[filter.key]?.includes(opt.value)
                                        : selectedFilters[filter.key] === opt.value;
                                    return (
                                        <DropdownMenuItem
                                            key={opt.value}
                                            onClick={() => handleFilterSelect(filter.key, opt.value)}
                                            className={cn(isSelected && "text-indigo-600 bg-indigo-50 font-bold dark:bg-indigo-950/40 dark:text-indigo-400")}
                                        >
                                            <div className="flex items-center gap-2 flex-1">
                                                {!filter.searchable && <div className={cn("h-3.5 w-3.5 rounded border flex items-center justify-center transition-all", isSelected ? "bg-indigo-600 border-indigo-600 text-white" : "border-slate-300 dark:border-slate-600")}>
                                                    {isSelected && <Check className="h-2.5 w-2.5 stroke-[3px]" />}
                                                </div>}
                                                <span>{opt.label}</span>
                                            </div>
                                        </DropdownMenuItem>
                                    );
                                })}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                ))}

                {props.inlineActions}

                {/* 5. Secondary / "More Filters" Popover */}
                {(secondaryFilters.length > 0 || props.filterPanelContent || (props.columnsInFilterPanel && (config.columns || []).length > 0)) && (
                    <DropdownMenu onOpenChange={(open) => {
                        setIsFilterBackdropOpen(open && !props.filterPanelContent);
                        if (!open) setIsCustomDateOpen(false);
                    }}>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="sm"
                                aria-haspopup={props.filterPanelContent || props.columnsInFilterPanel ? "dialog" : undefined}
                                className="h-9 px-3 rounded-xl gap-1.5 font-bold text-xs border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-indigo-300 aria-expanded:border-primary/60 aria-expanded:bg-primary/10"
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
                                {props.filterPanelContent ? props.filterPanelLabel ?? "Filters" : props.columnsInFilterPanel ? props.filterPanelLabel ?? "Filter Settings" : "More Filters"}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            width={props.filterPanelContent ? props.filterPanelWidth ?? 420 : undefined}
                            dialogLabel={props.filterPanelContent || props.columnsInFilterPanel ? "Filter Settings" : undefined}
                            sideOffset={props.filterPanelContent || props.columnsInFilterPanel ? 8 : undefined}
                            className={cn("space-y-4", props.filterPanelContent || props.columnsInFilterPanel ? "max-h-[min(75vh,680px)] overflow-y-auto bg-popover p-4 text-popover-foreground dark:bg-popover" : "w-64 p-3")}
                        >
                            {secondaryFilters.length > 0 && (
                                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b">
                                    Additional Criteria
                                </div>
                            )}
                            {secondaryFilters.map((sf) => (
                                <div key={sf.key} className="space-y-1">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                        {sf.label}
                                    </label>
                                    {sf.type === "amount-range" || sf.type === "number-range" ? (
                                        <div className="flex items-center gap-2">
                                            <Input
                                                placeholder="Min"
                                                type="number"
                                                value={selectedFilters[sf.key]?.min || ""}
                                                onChange={(e) => handleRangeAmountChange(sf.key, "min", e.target.value)}
                                                className="h-8 text-xs rounded-lg"
                                            />
                                            <span className="text-slate-400 text-xs">-</span>
                                            <Input
                                                placeholder="Max"
                                                type="number"
                                                value={selectedFilters[sf.key]?.max || ""}
                                                onChange={(e) => handleRangeAmountChange(sf.key, "max", e.target.value)}
                                                className="h-8 text-xs rounded-lg"
                                            />
                                        </div>
                                    ) : (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs flex items-center justify-between font-medium">
                                                    <span className="truncate">
                                                        {selectedFilters[sf.key]?.length ? `${selectedFilters[sf.key].length} selected` : "Select..."}
                                                    </span>
                                                    <ChevronDown className="h-3 w-3 text-slate-400" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent className="w-56 max-h-48 overflow-y-auto">
                                                {(sf.options || []).map((o) => (
                                                    <DropdownMenuItem
                                                        key={o.value}
                                                        onClick={() => handleFilterSelect(sf.key, o.value)}
                                                        className="text-xs"
                                                    >
                                                        {o.label}
                                                    </DropdownMenuItem>
                                                ))}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}
                                </div>
                            ))}
                            {(props.filterPanelContent || props.columnsInFilterPanel) && (
                                <div className={cn(secondaryFilters.length > 0 && "border-t border-border pt-4")}>
                                    <div className="mb-4 flex items-center justify-between gap-3">
                                        <h2 className="text-sm font-semibold text-foreground">Filter Settings</h2>
                                        <DropdownMenuItem asChild className="h-8 w-8 justify-center rounded-lg p-0 text-muted-foreground hover:text-foreground">
                                            <button type="button" aria-label="Close report display"><X className="h-4 w-4" /></button>
                                        </DropdownMenuItem>
                                    </div>
                                    {props.filterPanelContent}
                                    {props.columnsInFilterPanel && (config.columns || []).length > 0 && <div className="mt-4 border-t border-border pt-4">
                                        <div className="mb-2 flex items-center justify-between"><div><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Columns &amp; Display</h3><p className="mt-1 text-[10px] text-muted-foreground">Choose which report fields are visible.</p></div><button type="button" onClick={handleResetColumns} className="flex items-center gap-1 text-xs font-semibold text-primary"><RotateCcw className="h-3 w-3" />Reset</button></div>
                                        <div className="max-h-56 space-y-1 overflow-y-auto">{(config.columns || []).map((col) => {
                                            const isVisible = visibleColumns.includes(col.key);
                                            return <button key={col.key} type="button" disabled={col.locked} onClick={() => handleToggleColumn(col.key)} className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-muted/60", col.locked && "opacity-60")}><span className="flex items-center gap-2">{isVisible ? <Eye className="h-3.5 w-3.5 text-indigo-600" /> : <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />}{col.label}</span>{col.locked ? <span className="text-[9px] font-bold uppercase text-muted-foreground">Required</span> : isVisible ? <Check className="h-3.5 w-3.5 text-indigo-600" /> : null}</button>;
                                        })}</div>
                                    </div>}
                                </div>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}

                {/* 6. Column Visibility Menu */}
                {(config.columns || []).length > 0 && !props.columnsInFilterPanel && (
                    <DropdownMenu onOpenChange={(open) => {
                        setIsFilterBackdropOpen(open);
                        if (!open) setIsCustomDateOpen(false);
                    }}>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setIsCustomDateOpen(false)}
                                className="h-9 px-3 rounded-xl gap-1.5 font-bold text-xs border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-indigo-300"
                            >
                                <Settings2 className="h-3.5 w-3.5 text-indigo-500" />
                                Columns
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-64 p-2 z-[60]">
                            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">Table Columns</h4>
                                <p className="text-[10px] text-slate-400">Toggle column visibility</p>
                            </div>
                            <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
                                {(config.columns || []).map((col) => {
                                    const isVisible = visibleColumns.includes(col.key);
                                    return (
                                        <DropdownMenuItem
                                            key={col.key}
                                            onClick={() => handleToggleColumn(col.key)}
                                            closeOnSelect={false}
                                            className={cn("flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer", col.locked && "opacity-60 cursor-not-allowed")}
                                        >
                                            <div className="flex items-center gap-2">
                                                {isVisible ? <Eye className="h-3.5 w-3.5 text-indigo-600" /> : <EyeOff className="h-3.5 w-3.5 text-slate-400" />}
                                                <span className={cn(isVisible && "font-bold text-slate-900 dark:text-slate-100")}>
                                                    {col.label}
                                                </span>
                                            </div>
                                            {col.locked ? (
                                                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Required</span>
                                            ) : (
                                                <div className={cn("h-3.5 w-3.5 rounded border flex items-center justify-center", isVisible ? "bg-indigo-600 border-indigo-600 text-white" : "border-slate-300")}>
                                                    {isVisible && <Check className="h-2.5 w-2.5 stroke-[3px]" />}
                                                </div>
                                            )}
                                        </DropdownMenuItem>
                                    );
                                })}
                            </div>
                            <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <span className="text-[10px] text-slate-400">
                                    {visibleColumns.length} of {(config.columns || []).length} Active
                                </span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={handleResetColumns}
                                    className="h-6 px-2 text-[10px] text-indigo-600 hover:bg-indigo-50 font-bold"
                                >
                                    Reset
                                </Button>
                            </div>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}

                {/* 7. Optional Page-Specific Custom Actions Slot */}
                {props.actions ? (
                    <div className="flex items-center gap-2 ml-auto">
                        {props.actions}
                    </div>
                ) : null}
            </div>

            {/* 8. Active Filter Tags & Clear All */}
            {(activeFilterCount > 0 || searchValue) && (
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                    <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Active Filters</span>

                    {searchValue && (
                        <div className="flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                            <span>Search: "{searchValue}"</span>
                            <button onClick={() => handleSearchChange("")} className="hover:text-indigo-900">
                                <X className="h-3 w-3" />
                            </button>
                        </div>
                    )}

                    {Object.entries(selectedFilters).map(([key, val]) => {
                        if (!val) return null;
                        const filterDef = allFilters.find(f => f.key === key);
                        const label = filterDef?.label || key;

                        if (Array.isArray(val)) {
                            return val.map((v) => {
                                const opt = filterDef?.options?.find(o => o.value === v);
                                return (
                                    <div key={key + v} className="flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                                        <span>{label}: {opt ? opt.label : v}</span>
                                        <button onClick={() => removeFilterItem(key, v)} className="hover:text-indigo-900">
                                            <X className="h-3 w-3" />
                                        </button>
                                    </div>
                                );
                            });
                        }

                        if (typeof val === "object" && (val.min || val.max)) {
                            return (
                                <div key={key} className="flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                                    <span>{label}: {val.min || "0"} - {val.max || "No limit"}</span>
                                    <button onClick={() => removeFilterItem(key)} className="hover:text-indigo-900">
                                        <X className="h-3 w-3" />
                                    </button>
                                </div>
                            );
                        }

                        const opt = filterDef?.options?.find(o => o.value === val);
                        return (
                            <div key={key} className="flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                                <span>{label}: {opt ? opt.label : String(val)}</span>
                                <button onClick={() => removeFilterItem(key)} className="hover:text-indigo-900">
                                    <X className="h-3 w-3" />
                                </button>
                            </div>
                        );
                    })}

                    <button
                        onClick={handleClearAll}
                        className="text-[10px] font-bold text-rose-600 hover:text-rose-700 uppercase tracking-wider ml-auto flex items-center gap-1"
                    >
                        <RotateCcw className="h-3 w-3" />
                        Clear All
                    </button>
                </div>
            )}
            </div>
        </>
    );
}
