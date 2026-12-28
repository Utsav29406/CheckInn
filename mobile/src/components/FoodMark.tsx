import Svg, { Circle, Path, Rect } from "react-native-svg";
import type { FoodType } from "../lib/api";

/** The familiar Indian food symbol: green dot for pure veg, red triangle for non-veg (as on the website). */
export function FoodMark({ type, size = 14, color }: { type: FoodType; size?: number; color?: string }) {
  const c = color ?? (type === "veg" ? "#15803d" : "#b42318");
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Rect x={1} y={1} width={14} height={14} rx={2} fill="#fff" stroke={c} strokeWidth={1.6} />
      {type === "veg" ? <Circle cx={8} cy={8} r={3.6} fill={c} /> : <Path d="M8 4.2l4.1 7.1H3.9z" fill={c} />}
    </Svg>
  );
}
