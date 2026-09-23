import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { AuthStackParamList } from "./types";
import { useAuthStore, selectNeedsProfileSetup } from "../store/auth";
import { SplashScreen } from "../screens/auth/SplashScreen";
import { WelcomeScreen } from "../screens/auth/WelcomeScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { OtpVerifyScreen } from "../screens/auth/OtpVerifyScreen";
import { ProfileSetupStep1Screen } from "../screens/auth/ProfileSetupStep1Screen";
import { ProfileSetupStep2Screen } from "../screens/auth/ProfileSetupStep2Screen";

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthStack() {
  // Verified OTP but bailed mid-onboarding → resume straight at step 1.
  const resumeOnboarding = useAuthStore(selectNeedsProfileSetup);

  return (
    <Stack.Navigator
      initialRouteName={resumeOnboarding ? "ProfileSetupStep1" : "Splash"}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "transparent" },
        animation: "fade",
      }}
    >
      <Stack.Screen name="Splash" component={SplashScreen} />
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="OtpVerify" component={OtpVerifyScreen} options={{ animation: "slide_from_right" }} />
      <Stack.Screen
        name="ProfileSetupStep1"
        component={ProfileSetupStep1Screen}
        options={{ animation: "slide_from_right", gestureEnabled: false }}
      />
      <Stack.Screen
        name="ProfileSetupStep2"
        component={ProfileSetupStep2Screen}
        options={{ animation: "slide_from_right" }}
      />
    </Stack.Navigator>
  );
}
