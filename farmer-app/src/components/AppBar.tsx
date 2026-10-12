import { Pressable, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { ocean } from "../theme";
import { useNotifications } from "../providers/NotificationsProvider";
import { useT } from "../i18n";

interface AppBarProps {
  title?: string;
  onBack?: () => void;
  onNotifications?: () => void;
  /** Right-side text (e.g. "Step 1 of 2"). Overrides the notifications bell. */
  rightText?: string;
}

/** Transparent top app bar: logo (or back) | title | notifications. */
export function AppBar({ title = "Matsya Sathi", onBack, onNotifications, rightText }: AppBarProps) {
  const insets = useSafeAreaInsets();
  const { unreadCount } = useNotifications();
  const t = useT();
  const showTagline = title.trim().toLowerCase() === "matsya sathi";

  return (
    <View
      style={{ paddingTop: insets.top }}
      className="w-full flex-row items-center px-md"
    >
      <View style={{ width: 48, height: 48, alignItems: "flex-start", justifyContent: "center" }}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            className="h-11 w-11 items-center justify-center rounded-full active:bg-white/10"
          >
            <Icon name="arrow-back" size={24} />
          </Pressable>
        ) : (
          <Logo size={32} glass />
        )}
      </View>

      <View className="min-w-0 flex-1 items-center px-xs">
        <Text numberOfLines={1} className="font-headline text-xl text-white">
          {title}
        </Text>
        {showTagline ? <Tagline text={t("tagline")} /> : null}
      </View>

      <View style={{ width: 48, height: 48, alignItems: "flex-end", justifyContent: "center" }}>
        {rightText ? (
          <Text className="font-label text-sm text-white/80">{rightText}</Text>
        ) : (
          <Pressable
            onPress={onNotifications}
            hitSlop={8}
            className="h-11 w-11 items-center justify-center rounded-full active:bg-white/10"
          >
            <Icon name="notifications-none" size={24} color={ocean.text} />
            {unreadCount > 0 ? (
              <View className="absolute right-1 top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full border border-ocean-deep bg-error px-1">
                <Text className="font-label text-[10px] text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        )}
      </View>
    </View>
  );
}

// Sunlit gold reads clearly on the teal ocean gradient, so the brand line
// stands out as a badge instead of faded caption text.
const TAGLINE_GOLD = ["#FFE7A3", "#FFC94D"] as const;

function Tagline({ text }: { text: string }) {
  return (
    <LinearGradient
      colors={TAGLINE_GOLD}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={{
        marginTop: 3,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.7)",
        paddingHorizontal: 10,
        paddingVertical: 2,
        maxWidth: "100%",
      }}
    >
      <Icon name="trending-up" size={12} color={ocean.deep} />
      <Text
        numberOfLines={1}
        className="font-label"
        style={{ color: ocean.deep, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase" }}
      >
        {text}
      </Text>
    </LinearGradient>
  );
}
