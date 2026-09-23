import "./global.css";

import { useCallback, useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  useFonts,
} from "@expo-google-fonts/manrope";

import { RootNavigator } from "./src/navigation/RootNavigator";
import { NotificationsProvider } from "./src/providers/NotificationsProvider";
import { useAuthStore } from "./src/store/auth";
import { ocean } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
  });
  const hydrated = useAuthStore((s) => s.hydrated);

  // Belt-and-braces: if SecureStore never resolves, don't hang on the splash.
  useEffect(() => {
    const t = setTimeout(() => useAuthStore.getState()._setHydrated(), 3000);
    return () => clearTimeout(t);
  }, []);

  const ready = fontsLoaded && hydrated;

  const onLayout = useCallback(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayout}>
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: ocean.deep }}>
          <StatusBar style="light" />
          <NotificationsProvider>
            <RootNavigator />
          </NotificationsProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
