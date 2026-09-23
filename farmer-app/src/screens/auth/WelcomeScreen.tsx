import { Image, Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { Logo } from "../../components/Logo";
import { Icon } from "../../components/Icon";
import { ocean } from "../../theme";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Welcome">;

const CARD_OVERLAP = 64;

export function WelcomeScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Screen>
      {/* Logo, top-right in the same frosted disc as splash */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: insets.top + 12,
          right: 24,
          zIndex: 20,
        }}
      >
        <Logo size={34} glass />
      </View>

      {/* Hero illustration */}
      <Animated.View
        entering={FadeIn.duration(700)}
        style={{
          flex: 1,
          overflow: "hidden",
          borderBottomLeftRadius: 48,
          borderBottomRightRadius: 48,
        }}
      >
        <Image
          source={require("../../../assets/welcome.png")}
          resizeMode="cover"
          accessibilityLabel="A farmer using Matsya Sathi at a fish pond"
          style={{ width: "100%", height: "100%" }}
        />
        {/* Soft curved fade so the photo dissolves into the solid teal panel */}
        <LinearGradient
          pointerEvents="none"
          colors={[
            "rgba(8,75,99,0)",
            "rgba(8,75,99,0.2)",
            "rgba(8,75,99,0.72)",
            ocean.deep,
          ]}
          locations={[0, 0.35, 0.72, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 168,
            borderBottomLeftRadius: 48,
            borderBottomRightRadius: 48,
          }}
        />
      </Animated.View>

      {/* Opaque teal panel — curved join, content centered, no image bleed */}
      <Animated.View
        entering={FadeInUp.delay(150).duration(600)}
        style={{
          marginTop: -CARD_OVERLAP,
          backgroundColor: ocean.deep,
          borderTopLeftRadius: 48,
          borderTopRightRadius: 48,
          paddingHorizontal: 24,
          paddingTop: 28,
          paddingBottom: Math.max(insets.bottom, 12) + 16,
          justifyContent: "center",
        }}
        className="z-10"
      >
        <View className="gap-sm">
          <Text className="font-headline text-3xl leading-tight text-white">
            Smart Aquaculture{"\n"}Starts Here
          </Text>
          <Text className="font-body text-base text-white/80">
            Learn from experts and connect with verified Aqua Doctors for
            healthier, more productive farms.
          </Text>
        </View>

        <Pressable
          onPress={() => navigation.navigate("Login")}
          style={({ pressed }) => [
            {
              marginTop: 32,
              borderRadius: 999,
              overflow: "hidden",
              transform: [{ scale: pressed ? 0.98 : 1 }],
              shadowColor: "#00bcd4",
              shadowOpacity: 0.5,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 8,
            },
          ]}
        >
          <LinearGradient
            colors={["#44d8f1", "#00bcd4"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{
              borderRadius: 999,
              paddingVertical: 16,
              paddingHorizontal: 24,
              minHeight: 56,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text className="font-label text-[14px] leading-5 text-white">
              Get Started
            </Text>
            <Icon
              name="arrow-forward"
              size={20}
              color="#ffffff"
              style={{ marginLeft: 8 }}
            />
          </LinearGradient>
        </Pressable>

        <Text className="mt-6 text-center font-label text-xs text-white/40">
          Powered by Aqua Doctor Solutions
        </Text>
      </Animated.View>
    </Screen>
  );
}
