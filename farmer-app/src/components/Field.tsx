import { useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { Icon, type IconName } from "./Icon";
import { ocean } from "../theme";

interface FieldProps extends Omit<TextInputProps, "style"> {
  label?: string;
  value: string;
  onChangeText: (t: string) => void;
  icon?: IconName;
  /** Fixed prefix inside the box, e.g. "+91". */
  prefix?: string;
  /** Fixed suffix inside the box, e.g. "seeds/acre". */
  suffix?: string;
  /** Replaces the trailing icon — e.g. a unit picker. */
  endAdornment?: ReactNode;
  helper?: string;
  error?: string;
  onBlur?: () => void;
  onFocus?: () => void;
}

/**
 * Labeled text input matching the mock-ups: white/90 label, translucent box that
 * brightens on focus, trailing icon or custom adornment, helper text, and a red
 * error row that replaces the helper when validation fails.
 */
export function Field({
  label,
  value,
  onChangeText,
  icon,
  prefix,
  suffix,
  endAdornment,
  helper,
  error,
  onBlur,
  onFocus,
  ...inputProps
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const borderClass = error
    ? "border-error"
    : focused
      ? "border-white"
      : "border-white/20";

  return (
    <View className="gap-xs">
      {label ? (
        <Text className="px-xs font-label text-sm text-white/90">{label}</Text>
      ) : null}
      <View
        className={`h-touch flex-row items-center rounded-xl border bg-white/10 px-md ${borderClass}`}
      >
        {prefix ? (
          <Text className="mr-sm border-r border-white/20 pr-sm font-body-medium text-base text-white">
            {prefix}
          </Text>
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor="rgba(255,255,255,0.45)"
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          style={{ flex: 1, color: ocean.text, fontFamily: "Manrope_400Regular", fontSize: 16 }}
          {...inputProps}
        />
        {endAdornment ? (
          endAdornment
        ) : suffix ? (
          <Text className="ml-sm font-label text-sm text-white/80">{suffix}</Text>
        ) : icon ? (
          <Icon name={icon} size={20} color="rgba(255,255,255,0.6)" />
        ) : null}
      </View>
      {error ? (
        <View className="flex-row items-center gap-xs px-xs">
          <Icon name="error-outline" size={14} color="#ffb4ab" />
          <Text className="font-label text-xs text-error">{error}</Text>
        </View>
      ) : helper ? (
        <Text className="px-xs text-xs text-white/60">{helper}</Text>
      ) : null}
    </View>
  );
}

/** Trailing unit picker used by the pond-size field (divider + label + chevron). */
export function FieldUnitPicker({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      className="ml-sm h-full flex-row items-center gap-xs border-l border-white/20 pl-md"
    >
      <Text className="font-label text-sm text-white/90">{label}</Text>
      <Icon name="expand-more" size={20} color="rgba(255,255,255,0.8)" />
    </Pressable>
  );
}
