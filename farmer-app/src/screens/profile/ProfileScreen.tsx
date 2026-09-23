import { useCallback, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { useAuthStore } from "../../store/auth";
import { useAsyncData } from "../../hooks/useAsyncData";
import { listMyEnquiries } from "../../api/catalog";
import { getSavedLessons } from "../../lib/learningProgress";
import { useTabBarContentInset } from "../../navigation/AppTabs";
import type { ProfileStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<ProfileStackParamList, "Profile">;

export function ProfileScreen({ navigation }: Props) {
  const profile = useAuthStore((s) => s.profile);
  const signOut = useAuthStore((s) => s.signOut);
  const bottomInset = useTabBarContentInset();
  const [savedCount, setSavedCount] = useState(0);
  const history = useAsyncData(() => listMyEnquiries({ pageSize: 1 }), [], {
    refetchOnFocus: true,
  });

  useFocusEffect(
    useCallback(() => {
      void getSavedLessons().then((list) => setSavedCount(list.length));
    }, []),
  );

  const confirmLogout = () =>
    Alert.alert("Log out", "You'll need to verify your number again to sign back in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: signOut },
    ]);

  if (!profile) return null;

  const location = [profile.village, profile.state].filter(Boolean).join(", ");
  const density = Number(profile.stockingDensity).toLocaleString("en-IN");
  const pond =
    Number.isInteger(profile.pondSize) || profile.pondSize % 1 === 0
      ? `${profile.pondSize} acres`
      : `${profile.pondSize} acres`;

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 24 }}>
      <AppBar onNotifications={() => navigation.navigate("Notifications" as never)} />

      <View className="px-md">
        <GlassCard className="items-center gap-sm p-lg">
          <Avatar
            name={profile.name}
            uri={profile.photoUrl}
            version={profile.updatedAt}
            size={112}
            rounded="full"
          />
          <Text className="mt-xs font-headline text-2xl text-white">{profile.name}</Text>
          <View className="flex-row items-center gap-xs">
            <Icon name="place" size={16} color="#44d8f1" />
            <Text className="font-body text-sm text-white/80">{location}</Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate("EditProfile")}
            className="mt-sm flex-row items-center gap-sm rounded-full border border-white/40 bg-white/10 px-lg py-sm active:bg-white/20"
          >
            <Icon name="edit" size={16} />
            <Text className="font-label text-sm text-white">Edit Profile</Text>
          </Pressable>
        </GlassCard>
      </View>

      <View className="gap-sm px-md">
        <Text className="font-title text-lg text-white">My Farm</Text>
        <View className="flex-row gap-sm">
          <FarmStat icon="set-meal" label="Species" value={profile.species} />
          <FarmStat icon="waves" label="Pond Size" value={pond} />
          <FarmStat icon="grid-on" label="Density" value={`${density} / acre`} />
        </View>
      </View>

      <View className="gap-sm px-md">
        <Text className="font-title text-lg text-white">Settings</Text>
        <GlassCard className="overflow-hidden">
          <SettingRow
            icon="history"
            label="Consultation History"
            value={String(history.data?.total ?? 0)}
            onPress={() => navigation.navigate("ConsultationHistory")}
          />
          <Divider />
          <SettingRow
            icon="translate"
            label="Language"
            value="English"
            onPress={() =>
              Alert.alert("Language", "The app is currently available in English.")
            }
          />
          <Divider />
          <SettingRow
            icon="notifications-none"
            label="Notifications"
            value="On"
            onPress={() => navigation.navigate("Notifications" as never)}
          />
          <Divider />
          <SettingRow
            icon="bookmark-border"
            label="Saved Lessons"
            value={String(savedCount)}
            onPress={() => navigation.navigate("SavedLessons")}
          />
          <Divider />
          <SettingRow
            icon="help-outline"
            label="Help & Support"
            onPress={() => navigation.navigate("HelpSupport")}
          />
        </GlassCard>
      </View>

      <View className="px-md">
        <Button
          label="Log Out"
          icon="logout"
          variant="outline"
          onPress={confirmLogout}
        />
      </View>
    </Screen>
  );
}

function FarmStat({
  icon,
  label,
  value,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  value: string;
}) {
  return (
    <GlassCard className="min-w-0 flex-1 items-center gap-xs p-sm">
      <Icon name={icon} size={22} color="#44d8f1" />
      <Text className="font-label text-[11px] uppercase tracking-wider text-white/70">
        {label}
      </Text>
      <Text numberOfLines={2} className="text-center font-title text-sm text-white">
        {value}
      </Text>
    </GlassCard>
  );
}

function SettingRow({
  icon,
  label,
  value,
  onPress,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center justify-between p-lg active:bg-white/10"
    >
      <View className="flex-row items-center gap-md">
        <Icon name={icon} size={20} color="#ffffff" />
        <Text className="font-body text-base text-white">{label}</Text>
      </View>
      <View className="flex-row items-center gap-sm">
        {value ? (
          <Text className="font-label text-sm text-white/90">{value}</Text>
        ) : null}
        <Icon name="chevron-right" size={20} color="rgba(255,255,255,0.6)" />
      </View>
    </Pressable>
  );
}

function Divider() {
  return <View className="mx-lg h-[1px] bg-white/10" />;
}
