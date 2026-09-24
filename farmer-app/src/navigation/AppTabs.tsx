import { useContext, useRef, useState, type RefObject } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  BottomTabBarHeightCallbackContext,
  createBottomTabNavigator,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { BlurView, BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TabIcon, type TabIconName } from "../components/TabIcon";
import { ConsultStack, HomeStack, LearningStack, ProfileStack } from "./tabStacks";
import type { AppTabParamList } from "./types";

// Matches docs/design-reference/mobile-app/navbar.tsx + `.nav-glass` (global.css)
// — the source-of-truth "Immersive Ocean" nav design. Keep these two in sync.
const Tab = createBottomTabNavigator<AppTabParamList>();

/** Icon + label row height — matches the web reference's `h-[84px]`. */
export const TAB_BAR_HEIGHT = 84;

const BAR_RADIUS = 24; // rounded-t-3xl — top corners only, bar sits flush at the bottom
const BAR_BORDER_COLOR = "rgba(255, 255, 255, 0.10)"; // border-t border-white/10
const BAR_TINT = "rgba(8, 75, 99, 0.80)"; // bg-[#084B63]/80
// shadow-[0px_-8px_32px_rgba(0,0,0,0.2)] — RN can't cast an upward shadow on
// Android, so the same separation is drawn as a gradient strip above the bar.
const BAR_SHADOW_HEIGHT = 24;
/** Shortest the icon + label column may get before the bar grows past 84. */
const CONTENT_MIN_HEIGHT = 56;
// `bg-white/20 rounded-full scale-125 blur-sm` on the active tab. RN has no
// blur filter for a view's own pixels, so the blurred bloom is drawn as a
// radial gradient — peak opacity at the centre, feathered out to nothing.
const ACTIVE_GLOW_WIDTH = 76;
const ACTIVE_GLOW_HEIGHT = 56;
const ACTIVE_GLOW_OPACITY = 0.28;

/**
 * Total bar height. The web reference is `h-[84px] pb-safe` under border-box,
 * so the safe-area padding squeezes the icons up *inside* 84px rather than
 * making the bar taller — only a large inset can push it past 84.
 */
function barHeight(bottomGap: number) {
  return Math.max(TAB_BAR_HEIGHT, CONTENT_MIN_HEIGHT + bottomGap);
}

/** Extra scroll padding so content can clear the floating tab bar. */
export function useTabBarContentInset(extra = 16) {
  const insets = useSafeAreaInsets();
  return barHeight(Math.max(insets.bottom, 8)) + extra;
}

const TABS: {
  name: keyof AppTabParamList;
  label: string;
  icon: TabIconName;
}[] = [
  { name: "HomeTab", label: "Home", icon: "home" },
  { name: "LearningTab", label: "Learning", icon: "school" },
  { name: "ConsultTab", label: "Consult", icon: "medical_services" },
  { name: "ProfileTab", label: "Profile", icon: "person" },
];

function TabButton({
  focused,
  tab,
  onPress,
}: {
  focused: boolean;
  tab: (typeof TABS)[number];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={tab.label}
      // No explicit height — the row stretches each button to the content area
      // left over after the safe-area padding.
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Inner box hugs the icon + label so the active glow can centre behind both. */}
      <View style={{ alignItems: "center", justifyContent: "center" }}>
        {focused ? (
          // Reference: `absolute inset-0 bg-white/20 rounded-full scale-125 blur-sm`.
          // RN has no blur filter for a view's own pixels, so the blurred edge is
          // drawn as a radial gradient: flat white/20 core, feathered to nothing.
          <Svg
            width={ACTIVE_GLOW_WIDTH}
            height={ACTIVE_GLOW_HEIGHT}
            pointerEvents="none"
            style={{ position: "absolute" }}
          >
            <Defs>
              <RadialGradient id="activeTabGlow" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0%" stopColor="#ffffff" stopOpacity={ACTIVE_GLOW_OPACITY} />
                <Stop offset="40%" stopColor="#ffffff" stopOpacity={ACTIVE_GLOW_OPACITY * 0.6} />
                <Stop offset="70%" stopColor="#ffffff" stopOpacity={ACTIVE_GLOW_OPACITY * 0.22} />
                <Stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Ellipse
              cx={ACTIVE_GLOW_WIDTH / 2}
              cy={ACTIVE_GLOW_HEIGHT / 2}
              rx={ACTIVE_GLOW_WIDTH / 2}
              ry={ACTIVE_GLOW_HEIGHT / 2}
              fill="url(#activeTabGlow)"
            />
          </Svg>
        ) : null}
        <TabIcon
          name={tab.icon}
          filled={focused}
          size={24}
          color={focused ? "#ffffff" : "rgba(255,255,255,0.60)"}
        />
        <Text
          numberOfLines={1}
          style={{
            marginTop: 4,
            fontFamily: "Manrope_600SemiBold",
            fontSize: 12,
            lineHeight: 16,
            color: focused ? "#ffffff" : "rgba(255,255,255,0.60)",
            textAlign: "center",
          }}
        >
          {tab.label}
        </Text>
      </View>
    </Pressable>
  );
}

function OceanTabBar({
  state,
  navigation,
  insets,
  blurTarget,
  blurReady,
}: BottomTabBarProps & {
  blurTarget: RefObject<View | null>;
  blurReady: boolean;
}) {
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const bottomGap = Math.max(insets.bottom, 8);

  return (
    <View
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
    >
      {/* Upward shadow so the bar reads as a panel above the scrolling content. */}
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", "rgba(0,0,0,0.20)"]}
        style={{ height: BAR_SHADOW_HEIGHT }}
      />
      <View
        style={{
          height: barHeight(bottomGap),
          borderTopLeftRadius: BAR_RADIUS,
          borderTopRightRadius: BAR_RADIUS,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: BAR_BORDER_COLOR,
          overflow: "hidden",
        }}
      >
        {/* Mounted only once the blur target is live — see AppTabs below. */}
        {blurReady ? (
          <BlurView
            intensity={90}
            tint="dark"
            blurMethod="dimezisBlurView"
            blurReductionFactor={2}
            blurTarget={blurTarget}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: BAR_TINT }]} />

        <View
          style={{
            flex: 1,
            flexDirection: "row",
            paddingBottom: bottomGap,
          }}
        >
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const tab = TABS.find((t) => t.name === route.name)!;
            return (
              <TabButton
                key={route.key}
                focused={focused}
                tab={tab}
                onPress={() => {
                  const event = navigation.emit({
                    type: "tabPress",
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    navigation.navigate(route.name as never);
                  }
                }}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

export function AppTabs() {
  // Android's real (non-fallback) blur needs a reference to the view it should
  // blur — wrapping the whole tab tree lets the bar's BlurView sample the screen
  // content behind it. iOS blurs natively and ignores this.
  const blurTargetRef = useRef<View | null>(null);

  // BlurView resolves `blurTarget.current` exactly once, in its own
  // componentDidMount (its componentDidUpdate check compares the same ref
  // object against itself, so it never re-resolves). BlurTargetView is an
  // ancestor, and React attaches ancestor refs only after descendants mount —
  // so the BlurView would always read null and fall back to no blur. Tracking
  // the node in state lets us hold the bar back until the ref is live.
  const [blurReady, setBlurReady] = useState(false);

  return (
    <BlurTargetView
      ref={blurTargetRef}
      // Fires after the ref above is attached, which is the signal we need.
      onLayout={() => {
        if (!blurReady && blurTargetRef.current) setBlurReady(true);
      }}
      style={{ flex: 1 }}
    >
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            position: "absolute",
            backgroundColor: "transparent",
            borderTopWidth: 0,
            elevation: 0,
            shadowOpacity: 0,
          },
        }}
        tabBar={(props) => (
          <OceanTabBar {...props} blurTarget={blurTargetRef} blurReady={blurReady} />
        )}
      >
        <Tab.Screen name="HomeTab" component={HomeStack} />
        <Tab.Screen name="LearningTab" component={LearningStack} />
        <Tab.Screen name="ConsultTab" component={ConsultStack} />
        <Tab.Screen name="ProfileTab" component={ProfileStack} />
      </Tab.Navigator>
    </BlurTargetView>
  );
}
