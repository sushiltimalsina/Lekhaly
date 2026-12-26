"use client";
import * as React from "react";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
export function useReportDisplay(){const [currency,setCurrency]=React.useState(()=>getCurrencySettings());const regional=useSettings();const {dateFormat}=useDateFormat();React.useEffect(()=>subscribeUi((s)=>setCurrency({currencyCode:s.currencyCode,currencySymbol:s.currencySymbol,numberFormat:s.numberFormat})),[]);const formatAmount=React.useCallback((value:unknown,code:string)=>{const amount=Number(value??0);const locale=currency.numberFormat==="en-IN"?"en-IN":"en-US";const formatted=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(amount));const symbol=code===currency.currencyCode&&regional.ledgerShowCurrencySymbol?currency.currencySymbol:code;return <span className="whitespace-nowrap font-mono tabular-nums">{amount<0?"(":""}{symbol} {formatted}{amount<0?")":""}</span>;},[currency,regional.ledgerShowCurrencySymbol]);const formatDate=React.useCallback((value:string)=>getDateDisplay({ad:value,format:dateFormat}).primary,[dateFormat]);return {formatAmount,formatDate};}
