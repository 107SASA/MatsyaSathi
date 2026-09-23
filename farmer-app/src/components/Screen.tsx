import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OceanBackground } from "./OceanBackground";
import { BottomWaves } from "./BottomWaves";

interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  /** Center content on both axes (Splash / Welcome / OTP). */
  center?: boolean;
  /** Extra bottom padding so content clears the tab bar / fixed footers. */
  contentBottomInset?: number;
  contentStyle?: ViewStyle;
  /** Rising bubbles overlay. Off on splash for a cleaner logo plate. */
  bubbles?: boolean;
  /** Animated cyan waves along the bottom edge (splash). */
  waves?: boolean;
}

/**
 * Ocean-gradient page shell: safe area + keyboard avoidance + optional scroll.
 * Every screen renders inside this.
 */
export function Screen({
  children,
  scroll,
  center,
  contentBottomInset = 0,
  contentStyle,
  bubbles = true,
  waves = false,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  // Top inset is owned by <AppBar>; fully-centered screens (Splash/Welcome) don't need it.
  const pad: ViewStyle = {
    paddingTop: 0,
    paddingBottom: contentBottomInset,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };

  const inner = center
    ? { flexGrow: 1, justifyContent: "center" as const }
    : { flexGrow: 1 };

  return (
    <OceanBackground bubbles={bubbles}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: "transparent" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {scroll ? (
          <ScrollView
            style={{ flex: 1, backgroundColor: "transparent" }}
            contentContainerStyle={[pad, inner, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View
            style={[
              { flex: 1, backgroundColor: "transparent" },
              pad,
              center && inner,
              contentStyle,
            ]}
          >
            {children}
          </View>
        )}
      </KeyboardAvoidingView>
      {waves ? <BottomWaves /> : null}
    </OceanBackground>
  );
}
