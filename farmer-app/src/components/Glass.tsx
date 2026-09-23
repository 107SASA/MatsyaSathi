import type { ReactNode } from "react";
import { Pressable, View, type ViewProps } from "react-native";

/**
 * Glassmorphism panel from the mock-ups. RN has no `backdrop-filter`, so a
 * translucent white fill + hairline border over the ocean gradient gives the
 * same read.
 */
export function GlassCard({
  children,
  className = "",
  strong,
  ...rest
}: ViewProps & { children: ReactNode; strong?: boolean }) {
  return (
    <View
      className={`rounded-xl border border-glass-border ${
        strong ? "bg-glass-strong" : "bg-glass"
      } ${className}`}
      {...rest}
    >
      {children}
    </View>
  );
}

export function GlassRow({
  children,
  onPress,
  className = "",
}: {
  children: ReactNode;
  onPress?: () => void;
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center rounded-xl border border-glass-border bg-glass p-md active:bg-glass-strong ${className}`}
    >
      {children}
    </Pressable>
  );
}
