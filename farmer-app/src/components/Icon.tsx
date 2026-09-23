import { MaterialIcons } from "@expo/vector-icons";
import { ocean } from "../theme";

export type IconName = keyof typeof MaterialIcons.glyphMap;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  style?: object;
}

/** Thin wrapper over MaterialIcons — the Stitch mock-ups use Material Symbols. */
export function Icon({ name, size = 24, color = ocean.text, style }: IconProps) {
  return <MaterialIcons name={name} size={size} color={color} style={style} />;
}
