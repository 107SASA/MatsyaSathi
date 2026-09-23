import {
  DarkTheme,
  NavigationContainer,
  type Theme,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { RootStackParamList } from "./types";
import { selectIsAuthenticated, useAuthStore } from "../store/auth";
import { colors, fontFamily, ocean } from "../theme";
import { AuthStack } from "./AuthStack";
import { AppTabs } from "./AppTabs";
import { NotificationsScreen } from "../screens/notifications/NotificationsScreen";

const Root = createNativeStackNavigator<RootStackParamList>();

// Dark base — the app is white-on-ocean everywhere.
const navTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primaryFixedDim,
    background: ocean.deep,
    card: ocean.deep,
    text: ocean.text,
    border: "rgba(255,255,255,0.1)",
    notification: colors.error,
  },
  fonts: {
    ...DarkTheme.fonts,
    regular: { fontFamily: fontFamily.body, fontWeight: "400" },
    medium: { fontFamily: fontFamily["body-medium"], fontWeight: "500" },
  },
};

export function RootNavigator() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated);

  return (
    <NavigationContainer theme={navTheme}>
      <Root.Navigator
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: ocean.deep } }}
      >
        {isAuthenticated ? (
          <>
            <Root.Screen name="App" component={AppTabs} />
            <Root.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{ presentation: "card", animation: "slide_from_right" }}
            />
          </>
        ) : (
          <Root.Screen name="Auth" component={AuthStack} />
        )}
      </Root.Navigator>
    </NavigationContainer>
  );
}
