import {
  ArrowRightLeft,
  Ban,
  BookOpen,
  ClipboardCheck,
  CreditCard,
  Clock,
  PackageMinus,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";

export const transactionReportIcons = {
  sales: TrendingUp,
  salesReturn: RotateCcw,
  salesOrder: ClipboardCheck,
  purchase: ShoppingBag,
  purchaseReturn: PackageMinus,
  purchaseOrder: Truck,
  paymentRegister: CreditCard,
} as const;

export const voucherRegisterIcons = {
  receipt: Wallet,
  contra: ArrowRightLeft,
  journal: BookOpen,
  reversal: RotateCcw,
  voided: Ban,
  unposted: Clock,
} as const;
