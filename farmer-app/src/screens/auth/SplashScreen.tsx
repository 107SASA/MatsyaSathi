import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { Logo } from "../../components/Logo";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/auth";

type Props = NativeStackScreenProps<AuthStackParamList, "Splash">;

function WaveRing({ delay }: { delay: number }) {
  const p = useSharedValue(0);

  useEffect(() => {
    p.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, {
          duration: 2500,
          easing: Easing.bezier(0.36, 0.11, 0.89, 0.32),
        }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(p);
  }, [delay, p]);

  const style = useAnimatedStyle(() => ({
    width: 4 + p.value * 76,
    height: 4 + p.value * 76,
    borderWidth: 4 - p.value * 3,
    opacity: 0.85 * (1 - p.value),
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          borderRadius: 999,
          borderColor: "#59d8e5",
        },
        style,
      ]}
    />
  );
}

export function SplashScreen({ navigation }: Props) {
  const hydrated = useAuthStore((s) => s.hydrated);
  const logoScale = useSharedValue(0.92);

  useEffect(() => {
    logoScale.value = withSequence(
      withTiming(1.03, { duration: 900, easing: Easing.out(Easing.cubic) }),
      withRepeat(withTiming(1.0, { duration: 2600, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
    return () => cancelAnimation(logoScale);
  }, [logoScale]);

  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => navigation.replace("Welcome"), 2400);
    return () => clearTimeout(t);
  }, [hydrated, navigation]);

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: logoScale.value }],
  }));

  return (
    <Screen center bubbles={false} waves>
      <View className="items-center gap-xl px-lg">
        <Animated.View style={logoStyle} className="items-center gap-lg">
          <Logo size={148} glass />
          <View className="items-center gap-xs">
            <Text className="font-display text-3xl tracking-tight text-white">
              Matsya Sathi
            </Text>
            <Text className="font-label text-xs uppercase tracking-[3px] text-[#7fe8f5]">
              Powered by Aqua Doctor Solutions
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          entering={FadeInDown.delay(350).duration(800)}
          className="items-center gap-lg"
        >
          <View
            style={{
              width: 80,
              height: 80,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <WaveRing delay={0} />
            <WaveRing delay={800} />
            <WaveRing delay={1600} />
          </View>
        </Animated.View>
      </View>
    </Screen>
  );
}
