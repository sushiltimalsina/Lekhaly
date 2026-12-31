import * as React from "react";
import { NEPALI_RUPEE_ICON_GLYPH } from "../../lib/currency-symbols";

type ReceiptVoucherIconProps = React.SVGProps<SVGSVGElement> & {
  size?: number | string;
};

export function ReceiptVoucherIcon({
  size = 24,
  ...props
}: ReceiptVoucherIconProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M6 3.25 8 4.75 10 3.25 12 4.75 14 3.25 16 4.75 18 3.25v17.5L16 19.25 14 20.75 12 19.25 10 20.75 8 19.25 6 20.75z" />
      <text
        x="12"
        y="12.6"
        fill="currentColor"
        stroke="none"
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="Arial, sans-serif"
        fontSize="9.5"
        fontWeight="700"
      >
        {NEPALI_RUPEE_ICON_GLYPH}
      </text>
    </svg>
  );
}
