import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Icon + label row height — matches the web reference's `h-[84px]`. */
export const TAB_BAR_HEIGHT = 84;

/** Shortest the icon + label column may get before the bar grows past 84. */
const CONTENT_MIN_HEIGHT = 56;

/**
 * Total bar height. The web reference is `h-[84px] pb-safe` under border-box,
 * so the safe-area padding squeezes the icons up *inside* 84px rather than
 * making the bar taller — only a large inset can push it past 84.
 */
export function barHeight(bottomGap: number) {
  return Math.max(TAB_BAR_HEIGHT, CONTENT_MIN_HEIGHT + bottomGap);
}

/** Extra scroll padding so content can clear the floating tab bar. */
export function useTabBarContentInset(extra = 16) {
  const insets = useSafeAreaInsets();
  return barHeight(Math.max(insets.bottom, 8)) + extra;
}
