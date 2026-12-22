import type { LucideIcon } from "lucide-react";

export function ReportPageIcon({ icon: Icon, size = "page" }: {
  icon: LucideIcon;
  size?: "page" | "card";
}) {
  const isCard = size === "card";
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center bg-primary text-primary-foreground shadow-xl shadow-primary/20 ${
        isCard ? "h-10 w-10 rounded-xl" : "h-12 w-12 rounded-2xl"
      }`}
    >
      <Icon className={isCard ? "h-5 w-5" : "h-6 w-6"} />
    </span>
  );
}
