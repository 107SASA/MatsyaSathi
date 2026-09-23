import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { colors, ocean } from "../theme";

type Variant = "primary" | "glass" | "container" | "whatsapp" | "outline";

interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  /** icon after the label instead of before */
  iconTrailing?: boolean;
  className?: string;
  fullWidth?: boolean;
}

const container: Record<Variant, string> = {
  primary: "bg-white",
  glass: "bg-glass-strong border border-glass-border",
  container: "bg-primary-container",
  whatsapp: "bg-[#25D366]",
  outline: "border border-white/40",
};
const textColor: Record<Variant, string> = {
  primary: "#0E7C95",
  glass: ocean.text,
  container: colors.onPrimary,
  whatsapp: "#ffffff",
  outline: ocean.text,
};

/** MD3-ish pill button covering every CTA style in the Immersive Ocean mock-ups. */
export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  icon,
  iconTrailing,
  className = "",
  fullWidth = true,
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const fg = textColor[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      className={`h-touch flex-row items-center justify-center gap-sm rounded-full px-lg active:opacity-80 ${
        container[variant]
      } ${fullWidth ? "w-full" : ""} ${isDisabled ? "opacity-50" : ""} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View className="flex-row items-center gap-sm">
          {icon && !iconTrailing ? <Icon name={icon} size={20} color={fg} /> : null}
          <Text style={{ color: fg }} className="font-label text-base">
            {label}
          </Text>
          {icon && iconTrailing ? <Icon name={icon} size={20} color={fg} /> : null}
        </View>
      )}
    </Pressable>
  );
}
