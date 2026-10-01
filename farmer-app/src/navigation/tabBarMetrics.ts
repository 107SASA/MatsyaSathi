import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Icon + label row inside the floating glass dock. */
export const TAB_BAR_HEIGHT = 64;

const BAR_TOP_GAP = 10;
const BAR_RIM = 3;

/** Extra scroll padding so content can clear the floating tab bar. */
export function useTabBarContentInset(extra = 16) {
  const insets = useSafeAreaInsets();
  const bottomGap = Math.max(insets.bottom, 8);
  return BAR_TOP_GAP + BAR_RIM + TAB_BAR_HEIGHT + bottomGap + extra;
}
