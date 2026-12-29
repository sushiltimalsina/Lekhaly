import Svg, { Path, Text as SvgText } from "react-native-svg";

type ReceiptVoucherIconProps = {
  size?: number;
  color?: string;
};

export function ReceiptVoucherIcon({
  size = 24,
  color = "#000",
}: ReceiptVoucherIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 3.25 8 4.75 10 3.25 12 4.75 14 3.25 16 4.75 18 3.25v17.5L16 19.25 14 20.75 12 19.25 10 20.75 8 19.25 6 20.75z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <SvgText
        x="12"
        y="12.6"
        fill={color}
        fontFamily="Arial"
        fontSize="9.5"
        fontWeight="700"
        textAnchor="middle"
        alignmentBaseline="middle"
      >
        रु
      </SvgText>
    </Svg>
  );
}
