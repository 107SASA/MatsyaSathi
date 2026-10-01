import { Pressable, ScrollView, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { TutorialThumb } from "../../components/TutorialThumb";
import { useAsyncData } from "../../hooks/useAsyncData";
import { listDoctors, listTutorials } from "../../api/catalog";
import { getMyWeather } from "../../api/weather";
import { useAuthStore } from "../../store/auth";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import { useT } from "../../i18n";
import type {
  AppTabParamList,
  HomeStackParamList,
} from "../../navigation/types";

type Props = CompositeScreenProps<
  NativeStackScreenProps<HomeStackParamList, "Home">,
  BottomTabScreenProps<AppTabParamList>
>;

export function HomeScreen({ navigation }: Props) {
  const profile = useAuthStore((s) => s.profile);
  const t = useT();
  const firstName = profile?.name?.split(" ")[0] ?? "Farmer";
  const tutorials = useAsyncData((signal) => listTutorials({ page: 1 }), [], {
    refetchOnFocus: true,
  });
  const weather = useAsyncData(() => getMyWeather(), [profile?.village, profile?.district, profile?.state], {
    refetchOnFocus: true,
  });
  const doctors = useAsyncData((signal) => listDoctors({ page: 1 }), [], {
    refetchOnFocus: true,
  });
  const bottomInset = useTabBarContentInset();

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 24 }}>
      <AppBar onNotifications={() => navigation.navigate("Notifications" as never)} />

      <View className="flex-row items-center gap-md px-md">
        <Avatar
          name={profile?.name}
          uri={profile?.photoUrl}
          version={profile?.updatedAt}
          size={52}
          rounded="full"
        />
        <View className="min-w-0 flex-1">
          <Text className="font-headline text-2xl text-white">{t("hello", { name: firstName })} 👋</Text>
          <Text className="mt-xs font-body text-base text-white/80">
            {t("pondsHealthy")}
          </Text>
        </View>
      </View>

      <View className="px-md">
        <WeatherCard weather={weather.data} loading={weather.loading && !weather.data} />
      </View>

      {/* Quick actions */}
      <View className="gap-sm px-md">
        <Text className="font-title text-lg text-white">{t("quickActions")}</Text>
        <View className="flex-row gap-md">
          <QuickAction
            icon="medical-services"
            label={t("consultDoctor")}
            onPress={() => navigation.navigate("ConsultTab", { screen: "Consult" })}
          />
          <QuickAction
            icon="school"
            label={t("learningLab")}
            onPress={() => navigation.navigate("LearningTab", { screen: "Learning" })}
          />
        </View>
      </View>

      {/* Latest tutorials */}
      <View className="gap-sm">
        <View className="flex-row items-center justify-between px-md">
          <Text className="font-title text-lg text-white">{t("latestTutorials")}</Text>
          <Pressable
            onPress={() => navigation.navigate("LearningTab", { screen: "Learning" })}
          >
            <Text className="font-label text-sm text-white/80">{t("viewAll")}</Text>
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 16, paddingHorizontal: 16 }}
        >
          {(tutorials.data?.items ?? []).slice(0, 6).map((t) => (
            <Pressable
              key={t.id}
              onPress={() =>
                navigation.navigate("LearningTab", {
                  screen: "VideoDetail",
                  params: { id: t.id },
                })
              }
              className="w-60"
            >
              <GlassCard className="overflow-hidden">
                <TutorialThumb
                  youtubeUrl={t.youtubeUrl}
                  pdfUrl={t.pdfUrl}
                  height={128}
                  rounded={0}
                />
                <View className="p-md">
                  <Text numberOfLines={2} className="font-label text-sm text-white/90">
                    {t.title}
                  </Text>
                  <Text className="mt-xs font-body text-xs text-white/60">
                    {t.category.name}
                  </Text>
                </View>
              </GlassCard>
            </Pressable>
          ))}
          {tutorials.initialLoading ? (
            <Text className="px-md py-lg font-body text-sm text-white/60">{t("loading")}</Text>
          ) : null}
        </ScrollView>
      </View>

      {/* Available experts */}
      <View className="gap-sm px-md">
        <Text className="font-title text-lg text-white">{t("availableExperts")}</Text>
        {(doctors.data?.items ?? []).slice(0, 3).map((d) => (
          <Pressable
            key={d.id}
            onPress={() =>
              navigation.navigate("ConsultTab", {
                screen: "DoctorProfile",
                params: { id: d.id },
              })
            }
          >
            <GlassCard className="flex-row items-center gap-md p-md">
              <Avatar name={d.name} uri={d.photoUrl} version={d.updatedAt} size={56} rounded={16} />
              <View className="flex-1">
                <Text className="font-label text-sm text-white">{d.name}</Text>
                <Text className="font-body text-xs italic text-white/70">
                  {d.categories[0]?.name ?? d.qualification} • {d.experienceYears}yr exp
                </Text>
              </View>
              <View className="flex-row items-center gap-xs rounded-lg bg-white/10 px-2 py-1">
                <Icon name="star" size={14} color="#fde047" />
                <Text className="font-label text-xs text-white">
                  {d.rating ? d.rating.toFixed(1) : "—"}
                </Text>
              </View>
            </GlassCard>
          </Pressable>
        ))}
        {doctors.initialLoading ? (
          <Text className="font-body text-sm text-white/60">{t("loading")}</Text>
        ) : null}
      </View>
    </Screen>
  );
}

function WeatherCard({
  weather,
  loading,
}: {
  weather?: {
    available: boolean;
    temperatureC?: number;
    condition?: string;
    icon?: string;
    hint?: string;
    locationLabel: string;
    message?: string;
  };
  loading: boolean;
}) {
  const t = useT();
  const icon = (weather?.icon ?? "wb-sunny") as Parameters<typeof Icon>[0]["name"];
  const sunny = icon === "wb-sunny";

  return (
    <GlassCard strong className="flex-row items-center justify-between p-lg">
      <View className="min-w-0 flex-1 pr-md">
        <View className="flex-row items-center gap-xs">
          <Icon name="cloud" size={18} color="rgba(255,255,255,0.9)" />
          <Text className="font-label text-xs uppercase tracking-wide text-white/80">
            {t("weatherForecast")}
          </Text>
        </View>
        {loading ? (
          <Text className="mt-sm font-body text-base text-white/70">{t("fetchingWeather")}</Text>
        ) : weather?.available ? (
          <>
            <Text className="mt-sm text-5xl font-light text-white">{weather.temperatureC}°</Text>
            <Text className="mt-xs font-body-medium text-base text-white/80">
              {weather.condition}
            </Text>
            <Text className="font-body text-sm text-white/60">{weather.hint}</Text>
            {weather.locationLabel ? (
              <Text className="mt-xs font-label text-xs text-white/50">{weather.locationLabel}</Text>
            ) : null}
          </>
        ) : (
          <>
            <Text className="mt-sm font-body-medium text-base text-white/80">
              {t("weatherUnavailable")}
            </Text>
            <Text className="font-body text-sm text-white/60">
              {weather?.message ?? t("tryAgain")}
            </Text>
          </>
        )}
      </View>
      <View className="rounded-full border border-white/20 bg-white/10 p-md">
        <Icon name={icon} size={48} color={sunny ? "#fde047" : "#ffffff"} />
      </View>
    </GlassCard>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="h-20 flex-1 items-center justify-center gap-xs rounded-xl border border-glass-border bg-glass-strong active:opacity-80"
    >
      <Icon name={icon} size={24} />
      <Text className="font-label text-sm text-white">{label}</Text>
    </Pressable>
  );
}
