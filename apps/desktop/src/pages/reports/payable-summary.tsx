"use client";

import * as React from "react";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { getPartyAging } from "@/lib/api/reports";
import { Card, CardContent } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { Progress } from "@lekhaly/ui";
import { ArrowUpRight, Phone, ChevronRight, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

type PartySummary = {
    partyId: string;
    partyName: string;
    email?: string;
    phone?: string;
    supplierAdvanceBalance: number | string;
    payable: {
        totals: Record<string, number | string>;
        grossOutstanding: number | string;
        overdue: number | string;
        unagedOpeningBalance: number | string;
        controlBalance: number | string;
        unappliedCreditTotal: number | string;
    };
};
type PartyAgingReport = {
    rows: PartySummary[];
    payable: Omit<PartySummary["payable"], "totals"> & { totals: Record<string, number | string> };
    advances: { customer: number | string; supplier: number | string };
};

export default function PayableSummaryPage() {
    const [loading, setLoading] = React.useState(false);
    const [rows, setRows] = React.useState<PartySummary[]>([]);
    const [report, setReport] = React.useState<PartyAgingReport | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [asOf, setAsOf] = React.useState("");

    const run = React.useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await getPartyAging({ asOf: asOf ? `${asOf}T00:00:00.000Z` : undefined }) as PartyAgingReport;
            setReport(res);
            setRows(res.rows ?? []);
        } catch (e: any) {
            setError(e?.message ?? "Failed to load payables");
            setRows([]);
            setReport(null);
        } finally {
            setLoading(false);
        }
    }, [asOf]);

    React.useEffect(() => { void run(); }, [run]);

    const filteredRows = rows.filter(r => r.partyName.toLowerCase().includes(searchQuery.toLowerCase()));
    const totalPayables = Number(report?.payable.grossOutstanding ?? 0);
    const totalOverdue = Number(report?.payable.overdue ?? 0);

    const columns: Column<PartySummary>[] = [
        {
            key: "party", header: "Supplier", cell: (r) => (
                <Link to={`/vendors/${r.partyId}`} className="group block">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 font-black">
                            {r.partyName.charAt(0)}
                        </div>
                        <div className="flex flex-col">
                            <span className="font-bold group-hover:text-primary transition-colors">{r.partyName}</span>
                            <div className="flex gap-3 text-[10px] text-muted-foreground">
                                {r.phone && <span className="flex items-center gap-1"><Phone className="h-2 w-2" /> {r.phone}</span>}
                            </div>
                        </div>
                    </div>
                </Link>
            )
        },
        {
            key: "aging", header: "Liability Age", width: 200, cell: (r) => {
                const overdue = Number(r.payable.overdue ?? 0);
                const total = Number(r.payable.grossOutstanding ?? 0);
                const percent = total ? (overdue / total) * 100 : 0;
                return (
                    <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between text-[10px] uppercase font-bold text-muted-foreground">
                            <span>Overdue</span>
                            <span className="text-red-500">{Math.round(percent)}%</span>
                        </div>
                        <Progress value={percent} className="h-1.5" indicatorClassName="bg-red-500" />
                    </div>
                )
            }
        },
        {
            key: "total",
            header: <span className="w-full block text-right font-black">Total Payable</span>,
            align: "right", width: 180,
            cell: (r) => (
                <div className="flex flex-col items-end">
                    <MoneyText value={Number(r.payable.grossOutstanding ?? 0)} className="font-black text-lg text-red-600 dark:text-red-400" />
                    <span className="text-[10px] text-red-500 font-bold uppercase">Overdue: <MoneyText value={Number(r.payable.overdue ?? 0)} /></span>
                    <span className="text-[10px] text-muted-foreground">Unapplied credits: <MoneyText value={Number(r.payable.unappliedCreditTotal ?? 0)} /></span>
                    <span className="text-[10px] text-muted-foreground">Supplier advances: <MoneyText value={Number(r.supplierAdvanceBalance ?? 0)} /></span>
                    <span className="text-[10px] text-muted-foreground">Unaged opening: <MoneyText value={Number(r.payable.unagedOpeningBalance ?? 0)} /></span>
                    <span className="text-[10px] text-muted-foreground">Control balance: <MoneyText value={Number(r.payable.controlBalance ?? 0)} /></span>
                </div>
            )
        },
        {
            key: "action",
            header: "",
            width: 50,
            cell: (r) => <ChevronRight className="h-4 w-4 text-muted-foreground" />
        }
    ];

    return (
        <div className="space-y-6 pb-20 text-foreground">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <PageHeader title="Payable Summary" description="Tracking total amounts you owe to suppliers." />
                <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground">As of <input aria-label="As of date" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="ml-2 rounded-lg border border-border bg-background px-2 py-2 text-foreground" /></label>
                    <Button variant="outline" className="rounded-xl h-10 border-border/50" onClick={() => void run()} disabled={loading}><RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} /> Refresh</Button>
                </div>
            </div>

            <AdvancedFilterBar onSearch={setSearchQuery} />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="border-border/50 bg-red-600/5 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-red-600 flex items-center gap-2">
                            <ArrowUpRight className="h-3 w-3" /> Total Owed (Accounts Payable)
                        </div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={totalPayables} /></div>
                    </CardContent>
                </Card>
                <Card className="border-border/50 bg-red-600/5 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-red-600">Total Overdue</div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={totalOverdue} /></div>
                    </CardContent>
                </Card>
                <Card className="border-border/50 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Unapplied Credits</div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={Number(report?.payable.unappliedCreditTotal ?? 0)} /></div>
                    </CardContent>
                </Card>
                <Card className="border-border/50 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Supplier Advances</div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={Number(report?.advances.supplier ?? 0)} /></div>
                    </CardContent>
                </Card>
                <Card className="border-border/50 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Trade Payable Control</div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={Number(report?.payable.controlBalance ?? 0)} /></div>
                    </CardContent>
                </Card>
                <Card className="border-border/50 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Unaged Opening</div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={Number(report?.payable.unagedOpeningBalance ?? 0)} /></div>
                    </CardContent>
                </Card>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <p className="text-xs text-muted-foreground">Summary totals cover all suppliers; search filters the displayed rows only. Gross payables, credits, and advances are shown separately.</p>

            <Card className="border-border/50 glass-card overflow-hidden shadow-xl min-h-[400px]">
                <DataTable rows={filteredRows} columns={columns} loading={loading} emptyText="No outstanding payables found" className="border-none" rowClassName="hover:bg-red-50/50 dark:hover:bg-red-900/10 cursor-pointer" />
            </Card>
        </div>
    );
}


