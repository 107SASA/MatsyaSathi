import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

/**
 * Underwater bubbles rising bottom → top, matching the Stitch "Immersive Ocean"
 * mock-ups (`.bubble { animation: rise … }`). Pure Reanimated — no images, no
 * WebGL. Sits behind every screen inside <OceanBackground>, non-interactive.
 */

type Spec = {
  left: number; // 0..1 of width
  size: number; // px
  duration: number; // ms for one rise
  delay: number; // ms before the first rise
  drift: number; // px horizontal sway
};

// Hand-tuned so they feel scattered, not gridded (mirrors the mock-up's inline styles).
const BUBBLES: Spec[] = [
  { left: 0.08, size: 10, duration: 9000, delay: 0, drift: -18 },
  { left: 0.18, size: 6, duration: 7000, delay: 2600, drift: 12 },
  { left: 0.31, size: 15, duration: 11000, delay: 1200, drift: -22 },
  { left: 0.44, size: 8, duration: 8000, delay: 4200, drift: 16 },
  { left: 0.57, size: 5, duration: 6500, delay: 800, drift: -10 },
  { left: 0.63, size: 12, duration: 10000, delay: 3000, drift: 20 },
  { left: 0.74, size: 7, duration: 7500, delay: 5200, drift: -14 },
  { left: 0.83, size: 11, duration: 9500, delay: 1800, drift: 18 },
  { left: 0.92, size: 6, duration: 6800, delay: 3600, drift: -12 },
];

function Bubble({ spec, height, width }: { spec: Spec; height: number; width: number }) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withDelay(
      spec.delay,
      withRepeat(
        withTiming(1, { duration: spec.duration, easing: Easing.linear }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(t);
  }, [spec.delay, spec.duration, t]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(t.value, [0, 1], [height + 40, -40]) },
      { translateX: interpolate(t.value, [0, 0.5, 1], [0, spec.drift, 0]) },
      { scale: interpolate(t.value, [0, 0.15, 1], [0.6, 1, 1.1]) },
    ],
    // fade in from the seabed, fade out near the surface
    opacity: interpolate(t.value, [0, 0.12, 0.75, 1], [0, 0.35, 0.35, 0]),
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: spec.left * width,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: "rgba(255,255,255,0.55)",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: "rgba(255,255,255,0.7)",
        },
        style,
      ]}
    />
  );
}

export function Bubbles() {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {BUBBLES.map((spec, i) => (
        <Bubble key={i} spec={spec} height={height} width={width} />
      ))}
    </View>
  );
}
