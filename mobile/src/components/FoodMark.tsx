import { View } from "react-native";
import { brand } from "../lib/theme";
import type { FoodType } from "../lib/api";

/** India's veg / non-veg mark: a green dot or a red triangle in a square. */
export function FoodMark({ type, size = 14 }: { type: FoodType; size?: number }) {
  const color = type === "veg" ? brand.veg : brand.nonveg;
  const inner = size * 0.5;
  return (
    <View style={{ width: size, height: size, borderWidth: 1.5, borderColor: color, borderRadius: 3, alignItems: "center", justifyContent: "center" }}>
      {type === "veg" ? (
        <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: color }} />
      ) : (
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: inner / 2,
            borderRightWidth: inner / 2,
            borderBottomWidth: inner * 0.9,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderBottomColor: color,
          }}
        />
      )}
    </View>
  );
}
