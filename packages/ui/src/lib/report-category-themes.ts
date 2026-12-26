import {
  ArrowLeftRight,
  BarChart3 as ChartNoAxesCombined,
  BookOpen,
  Building2,
  Boxes,
  Coins,
  Landmark,
  LibraryBig,
  PieChart,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { REPORT_REGISTRY, type ReportCategory } from "./report-registry";

export const reportCategoryThemes: Record<ReportCategory, {
  icon: LucideIcon;
  foreground: string;
  background: string;
}> = {
  "Financial Statements": { icon: ChartNoAxesCombined, foreground: "#FFFFFF", background: "#2563EB" },
  "Accounting and Ledgers": { icon: BookOpen, foreground: "#FFFFFF", background: "#4F46E5" },
  "Sales Reports": { icon: TrendingUp, foreground: "#FFFFFF", background: "#059669" },
  "Purchase Reports": { icon: ShoppingCart, foreground: "#FFFFFF", background: "#EA580C" },
  "Voucher Registers": { icon: ReceiptText, foreground: "#FFFFFF", background: "#7C3AED" },
  "Accounting Books": { icon: LibraryBig, foreground: "#FFFFFF", background: "#475569" },
  "Receivables and Payables": { icon: ArrowLeftRight, foreground: "#FFFFFF", background: "#0891B2" },
  Inventory: { icon: Boxes, foreground: "#FFFFFF", background: "#0D9488" },
  "Taxation and Compliance": { icon: Landmark, foreground: "#FFFFFF", background: "#B45309" },
  "Fixed Assets & Depreciation": { icon: Building2, foreground: "#FFFFFF", background: "#0369A1" },
  "Audit and Controls": { icon: ShieldCheck, foreground: "#FFFFFF", background: "#BE123C" },
  "Business Analytics": { icon: PieChart, foreground: "#FFFFFF", background: "#9333EA" },
  "Foreign Currency": { icon: Coins, foreground: "#FFFFFF", background: "#A16207" },
};

export function getReportCategoryTheme(identifier: string) {
  if (identifier in reportCategoryThemes) {
    return reportCategoryThemes[identifier as ReportCategory];
  }
  const slug = identifier.split("/").filter(Boolean).pop();
  const report = REPORT_REGISTRY.find((entry) =>
    entry.path === identifier || entry.title === identifier || entry.id === identifier || entry.id === slug
  );
  return report ? reportCategoryThemes[report.category] : undefined;
}
