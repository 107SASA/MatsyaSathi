import { useEffect } from "react";
import { Dimensions, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

const SCREEN_W = Dimensions.get("window").width;
const WAVE_W = SCREEN_W * 2;
const HEIGHT = 128;

function wavePath(amplitude: number, baseline: number) {
  const periods = 4;
  const segment = WAVE_W / periods;
  let d = `M0 ${baseline}`;
  for (let i = 0; i < periods; i += 1) {
    const x = i * segment;
    d += ` C ${x + segment * 0.36} ${baseline - amplitude}, ${x + segment * 0.64} ${baseline + amplitude}, ${x + segment} ${baseline}`;
  }
  d += ` L ${WAVE_W} ${HEIGHT} L 0 ${HEIGHT} Z`;
  return d;
}

function SlidingWave({
  d,
  fill,
  duration,
}: {
  d: string;
  fill: string;
  duration: number;
}) {
  const x = useSharedValue(0);

  useEffect(() => {
    x.value = withRepeat(
      withTiming(-SCREEN_W, {
        duration,
        easing: Easing.linear,
      }),
      -1,
      false,
    );
    return () => cancelAnimation(x);
  }, [duration, x]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: 0,
          bottom: 0,
          width: WAVE_W,
          height: HEIGHT,
        },
        style,
      ]}
    >
      <Svg width={WAVE_W} height={HEIGHT} viewBox={`0 0 ${WAVE_W} ${HEIGHT}`}>
        <Path d={d} fill={fill} />
      </Svg>
    </Animated.View>
  );
}

/**
 * Soft water at the bottom of splash — same teal family as the ocean gradient,
 * no separate band, looping sine layers instead of a hard SVG blob.
 */
export function BottomWaves() {
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <SlidingWave
        d={wavePath(20, 42)}
        fill="rgba(43, 191, 212, 0.14)"
        duration={24000}
      />
      <SlidingWave
        d={wavePath(16, 58)}
        fill="rgba(14, 124, 149, 0.22)"
        duration={18000}
      />
      <SlidingWave
        d={wavePath(11, 74)}
        fill="rgba(255, 255, 255, 0.07)"
        duration={30000}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: HEIGHT,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
});
