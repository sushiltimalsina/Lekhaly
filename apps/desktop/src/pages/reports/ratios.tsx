"use client";

import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { getProfitLoss, getBalanceSheet } from "@/lib/api/reports";
import { Card, CardContent } from "@lekhaly/ui";
import { AlertCircle, TrendingUp, TrendingDown, Scale, Zap, DollarSign, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { MoneyText } from "@/components/app/money";
import { Skeleton } from "@lekhaly/ui";

export default function RatiosPage() {
    const [loading, setLoading] = React.useState(true);
    const [data, setData] = React.useState<any>(null);
    const [error, setError] = React.useState<string | null>(null);

    async function run() {
        setLoading(true);
        setError(null);
        try {
            const [pl, bs] = await Promise.all([
                getProfitLoss({}),
                getBalanceSheet({})
            ]);

            const sales = Number(pl.totalRevenue);
            const grossProfit = Number(pl.grossProfit);
            const opExp = Number(pl.operatingExpenses);
            const netProfit = Number(pl.netProfit);

            const assets = Number(bs.totals.assets);
            const liabilities = Number(bs.totals.liabilities);
            const equity = Number(bs.totals.equityIncludingProfit);

            // Calculate basic ratios
            setData({
                grossMargin: sales !== 0 ? (grossProfit / sales) * 100 : null,
                netMargin: sales !== 0 ? (netProfit / sales) * 100 : null,
                currentRatio: bs.ratios.currentRatio === null ? null : Number(bs.ratios.currentRatio),
                classificationComplete: bs.classification.configured,
                debtToEquity: equity > 0 ? liabilities / equity : null,
                returnOnAssets: assets > 0 ? (netProfit / assets) * 100 : null,
                efficiencyRatio: sales !== 0 ? (opExp / sales) * 100 : null
            });
        } catch (reason) {
            setData(null);
            setError(reason instanceof Error ? reason.message : "Could not load financial ratios.");
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => { run(); }, []);

    const RatioCard = ({ title, value, unit = "%", icon: Icon, description, goodThreshold, invert = false }: any) => {
        const available = typeof value === "number" && Number.isFinite(value);
        const isGood = available && (invert ? value < goodThreshold : value > goodThreshold);
        return (
            <Card className="border-border/40 shadow-sm hover:shadow-lg transition-all hover:border-primary/30 group">
                <CardContent className="p-6">
                    <div className="flex items-start justify-between mb-4">
                        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-slate-600 dark:text-slate-400 group-hover:bg-primary group-hover:text-white transition-colors">
                            <Icon className="h-5 w-5" />
                        </div>
                        {loading ? <Skeleton className="h-4 w-12" /> : !available ? (
                            <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-black uppercase text-amber-700">Unavailable</span>
                        ) : (
                            <div className={cn("flex items-center gap-1 text-[10px] font-black uppercase px-2 py-1 rounded-full", isGood ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700")}>
                                {isGood ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                                {isGood ? "Healthy" : "Check"}
                            </div>
                        )}
                    </div>
                    <div className="space-y-1">
                        <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">{title}</h3>
                        <div className="text-3xl font-black text-foreground">
                            {loading ? <Skeleton className="h-10 w-24" /> : !available ? (
                                <span className="text-base text-muted-foreground">Not available</span>
                            ) : (
                                <>
                                    {unit === "x" ? value.toFixed(2) : Math.round(value)}
                                    <span className="text-lg ml-1 font-bold text-muted-foreground">{unit}</span>
                                </>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-1">{description}</p>
                    </div>
                </CardContent>
            </Card>
        );
    };

    return (
        <div className="space-y-8 pb-20">
            <PageHeader title="Performance Ratios" description="Key financial metrics to track business growth and stability." />
            {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><AlertCircle className="h-4 w-4" />{error}</div>}
            {!loading && data?.currentRatio === null && (
                <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-800 dark:text-amber-300">
                    {data.classificationComplete ? "Current ratio requires positive current liabilities." : "Complete account classification in the Balance Sheet’s Reporting setup to calculate the current ratio."}
                </div>
            )}

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <RatioCard
                    title="Gross Margin"
                    value={data?.grossMargin ?? null}
                    icon={TrendingUp}
                    description="Profitability after cost of goods."
                    goodThreshold={30}
                />
                <RatioCard
                    title="Net Margin"
                    value={data?.netMargin ?? null}
                    icon={DollarSign}
                    description="Overall profitability for the period."
                    goodThreshold={10}
                />
                <RatioCard
                    title="Current Ratio"
                    value={data?.currentRatio ?? null}
                    unit="x"
                    icon={Scale}
                    description="Ability to pay short-term obligations."
                    goodThreshold={1.5}
                />
                <RatioCard
                    title="Efficiency Ratio"
                    value={data?.efficiencyRatio ?? null}
                    icon={Zap}
                    description="OpEx spend vs Revenue."
                    goodThreshold={40}
                    invert={true}
                />
                <RatioCard
                    title="Debt to Equity"
                    value={data?.debtToEquity ?? null}
                    unit="x"
                    icon={Wallet}
                    description="Financial leverage and risk."
                    goodThreshold={1}
                    invert={true}
                />
                <RatioCard
                    title="Return on Assets"
                    value={data?.returnOnAssets ?? null}
                    icon={TrendingUp}
                    description="How efficiently assets generate profit."
                    goodThreshold={5}
                />
            </div>
        </div>
    );
}

