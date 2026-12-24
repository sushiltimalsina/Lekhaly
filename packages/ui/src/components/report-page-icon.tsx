import type { LucideIcon } from "lucide-react";
import { getReportCategoryTheme } from "../lib/report-category-themes";
import type { ReportCategory } from "../lib/report-registry";

export function ReportPageIcon({ icon: Icon, size = "page", category, reportId, reportTitle }: {
  icon: LucideIcon;
  size?: "page" | "card";
  category?: ReportCategory;
  reportId?: string;
  reportTitle?: string;
}) {
  const isCard = size === "card";
  const theme = category
    ? getReportCategoryTheme(category)
    : reportId || reportTitle
      ? getReportCategoryTheme(reportId ?? reportTitle ?? "")
      : undefined;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center shadow-xl ${
        theme ? "" : "bg-primary text-primary-foreground shadow-primary/20"
      } ${
        isCard ? "h-10 w-10 rounded-xl" : "h-12 w-12 rounded-2xl"
      }`}
      style={theme ? { color: theme.foreground, backgroundColor: theme.background, boxShadow: "none" } : undefined}
    >
      <Icon className={isCard ? "h-5 w-5" : "h-6 w-6"} />
    </span>
  );
}
