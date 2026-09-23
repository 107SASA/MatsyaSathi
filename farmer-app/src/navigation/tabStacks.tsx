import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type {
  ConsultStackParamList,
  HomeStackParamList,
  LearningStackParamList,
  ProfileStackParamList,
} from "./types";

import { HomeScreen } from "../screens/home/HomeScreen";
import { LearningScreen } from "../screens/learning/LearningScreen";
import { VideoCoursesScreen } from "../screens/learning/VideoCoursesScreen";
import { VideoDetailScreen } from "../screens/learning/VideoDetailScreen";
import { ConsultScreen } from "../screens/consult/ConsultScreen";
import { DoctorProfileScreen } from "../screens/consult/DoctorProfileScreen";
import { WhatsAppPreviewScreen } from "../screens/consult/WhatsAppPreviewScreen";
import { ProfileScreen } from "../screens/profile/ProfileScreen";
import { EditProfileScreen } from "../screens/profile/EditProfileScreen";
import { ConsultationHistoryScreen } from "../screens/profile/ConsultationHistoryScreen";
import { SavedLessonsScreen } from "../screens/profile/SavedLessonsScreen";
import { HelpSupportScreen } from "../screens/profile/HelpSupportScreen";

// Screens paint their own ocean gradient + AppBar, so every stack is headerless
// with a transparent card.
const screenOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: "transparent" },
} as const;

const HomeNav = createNativeStackNavigator<HomeStackParamList>();
export function HomeStack() {
  return (
    <HomeNav.Navigator screenOptions={screenOptions}>
      <HomeNav.Screen name="Home" component={HomeScreen} />
    </HomeNav.Navigator>
  );
}

const LearningNav = createNativeStackNavigator<LearningStackParamList>();
export function LearningStack() {
  return (
    <LearningNav.Navigator screenOptions={screenOptions}>
      <LearningNav.Screen name="Learning" component={LearningScreen} />
      <LearningNav.Screen name="VideoCourses" component={VideoCoursesScreen} />
      <LearningNav.Screen name="VideoDetail" component={VideoDetailScreen} />
    </LearningNav.Navigator>
  );
}

const ConsultNav = createNativeStackNavigator<ConsultStackParamList>();
export function ConsultStack() {
  return (
    <ConsultNav.Navigator screenOptions={screenOptions}>
      <ConsultNav.Screen name="Consult" component={ConsultScreen} />
      <ConsultNav.Screen name="DoctorProfile" component={DoctorProfileScreen} />
      <ConsultNav.Screen name="WhatsAppPreview" component={WhatsAppPreviewScreen} />
    </ConsultNav.Navigator>
  );
}

const ProfileNav = createNativeStackNavigator<ProfileStackParamList>();
export function ProfileStack() {
  return (
    <ProfileNav.Navigator screenOptions={screenOptions}>
      <ProfileNav.Screen name="Profile" component={ProfileScreen} />
      <ProfileNav.Screen name="EditProfile" component={EditProfileScreen} />
      <ProfileNav.Screen name="ConsultationHistory" component={ConsultationHistoryScreen} />
      <ProfileNav.Screen name="SavedLessons" component={SavedLessonsScreen} />
      <ProfileNav.Screen name="HelpSupport" component={HelpSupportScreen} />
    </ProfileNav.Navigator>
  );
}
