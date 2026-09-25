import { useContext } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  BottomTabBarHeightCallbackContext,
  createBottomTabNavigator,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "../components/Icon";
import { ConsultStack, HomeStack, LearningStack, ProfileStack } from "./tabStacks";
import type { AppTabParamList } from "./types";

const Tab = createBottomTabNavigator<AppTabParamList>();

/** Icon + label row inside the glass dock. */
export const TAB_BAR_HEIGHT = 64;

const BAR_SIDE = 12;
const BAR_RADIUS = 28;
const BAR_TOP_GAP = 10;
const GLOW = "#44d8f1";

/** Extra scroll padding so content can clear the floating tab bar. */
export function useTabBarContentInset(extra = 16) {
  const insets = useSafeAreaInsets();
  return BAR_TOP_GAP + TAB_BAR_HEIGHT + Math.max(insets.bottom, 8) + extra;
}

const TABS: {
  name: keyof AppTabParamList;
  label: string;
  icon: IconName;
}[] = [
  { name: "HomeTab", label: "Home", icon: "home" },
  { name: "LearningTab", label: "Learning", icon: "school" },
  { name: "ConsultTab", label: "Consult", icon: "medical-services" },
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
      style={{
        flex: 1,
        height: TAB_BAR_HEIGHT,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          height: 32,
          width: 32,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {focused ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.20)",
            }}
          />
        ) : null}
        <Icon
          name={tab.icon}
          size={22}
          color={focused ? "#ffffff" : "rgba(255,255,255,0.60)"}
        />
      </View>
      <Text
        numberOfLines={1}
        style={{
          marginTop: 4,
          fontFamily: "Manrope_600SemiBold",
          fontSize: 11,
          lineHeight: 14,
          color: focused ? "#ffffff" : "rgba(255,255,255,0.60)",
          textAlign: "center",
        }}
      >
        {tab.label}
      </Text>
    </Pressable>
  );
}

function OceanTabBar({ state, navigation, insets }: BottomTabBarProps) {
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const bottomGap = Math.max(insets.bottom, 8);

  return (
    <View
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: BAR_SIDE,
        paddingTop: BAR_TOP_GAP,
        paddingBottom: bottomGap,
      }}
    >
      {/* Colored glow lives on this wrapper so overflow:hidden on the glass does not clip it. */}
      <View
        style={{
          borderRadius: BAR_RADIUS + 2,
          shadowColor: GLOW,
          shadowOpacity: 0.65,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 0 },
          elevation: 18,
        }}
      >
        {/* Soft cyan rim around the floating pill */}
        <View
          style={{
            borderRadius: BAR_RADIUS + 1,
            padding: 1.5,
            backgroundColor: "rgba(68,216,241,0.42)",
          }}
        >
          <View
            style={{
              height: TAB_BAR_HEIGHT,
              borderRadius: BAR_RADIUS,
              overflow: "hidden",
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: "rgba(255,255,255,0.38)",
            }}
          >
            <BlurView
              intensity={85}
              tint="dark"
              blurMethod="dimezisBlurView"
              blurReductionFactor={1}
              style={StyleSheet.absoluteFill}
            />
            {/* Tinted glass wash — kept translucent so the blur remains visible */}
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "rgba(8,75,99,0.28)" },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "rgba(255,255,255,0.08)" },
              ]}
            />
            <LinearGradient
              pointerEvents="none"
              colors={[
                "rgba(68,216,241,0.38)",
                "rgba(255,255,255,0.16)",
                "transparent",
              ]}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: 28,
              }}
            />

            <View
              style={{
                flex: 1,
                flexDirection: "row",
                height: TAB_BAR_HEIGHT,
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
      </View>
    </View>
  );
}

export function AppTabs() {
  return (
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
      tabBar={(props) => <OceanTabBar {...props} />}
    >
      <Tab.Screen name="HomeTab" component={HomeStack} />
      <Tab.Screen name="LearningTab" component={LearningStack} />
      <Tab.Screen name="ConsultTab" component={ConsultStack} />
      <Tab.Screen name="ProfileTab" component={ProfileStack} />
    </Tab.Navigator>
  );
}
