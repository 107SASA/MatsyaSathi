import { ScrollView, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { LoadingState, ErrorState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getDoctor } from "../../api/catalog";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ConsultStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<ConsultStackParamList, "DoctorProfile">;

export function DoctorProfileScreen({ navigation, route }: Props) {
  const { id } = route.params;
  const bottomInset = useTabBarContentInset(12);
  const { data, error, initialLoading, refetch } = useAsyncData(
    () => getDoctor(id),
    [id],
    { refetchOnFocus: true },
  );

  return (
    <Screen>
      <AppBar
        onBack={() => navigation.goBack()}
        onNotifications={() => navigation.navigate("Notifications" as never)}
      />

      {initialLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState message={error?.message} onRetry={refetch} />
      ) : (
        <View className="flex-1">
          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
            showsVerticalScrollIndicator={false}
          >
            <GlassCard className="items-center gap-md p-lg">
              <View>
                <Avatar name={data.name} uri={data.photoUrl} version={data.updatedAt} size={128} rounded={24} />
                <View className="absolute -bottom-1 -right-1 rounded-full border-4 border-[#0E7C95] bg-secondary p-1">
                  <Icon name="verified" size={18} />
                </View>
              </View>
              <Text className="text-center font-headline text-2xl text-white">
                {data.name}
              </Text>
              <Text className="text-center font-body-medium text-base text-white/80">
                {data.qualification}
              </Text>
              <View className="flex-row flex-wrap justify-center gap-sm">
                {data.categories.map((c) => (
                  <Badge key={c.id} text={c.name} />
                ))}
                <Badge text={`${data.experienceYears}+ yrs exp.`} />
              </View>
            </GlassCard>

            <View className="mt-lg flex-row gap-md">
              <Stat
                icon="workspace-premium"
                value={`${data.experienceYears}`}
                label="Years exp."
              />
              <Stat
                icon="star"
                value={data.rating ? data.rating.toFixed(1) : "—"}
                label="Rating"
                tint="#fde047"
              />
              <Stat
                icon="category"
                value={`${data.categories.length}`}
                label="Specialities"
              />
            </View>

            {data.about ? (
              <GlassCard className="mt-lg gap-sm p-lg">
                <SectionTitle icon="person" text="About Doctor" />
                <Text className="font-body text-sm leading-relaxed text-white/85">
                  {data.about}
                </Text>
              </GlassCard>
            ) : null}

            {data.categories.length ? (
              <GlassCard className="mt-lg gap-sm p-lg">
                <SectionTitle icon="psychology" text="Specializations" />
                <View className="flex-row flex-wrap gap-sm">
                  {data.categories.map((c) => (
                    <View
                      key={c.id}
                      className="flex-row items-center gap-xs rounded-xl border border-white/20 bg-white/10 px-md py-sm"
                    >
                      <Icon name="water-drop" size={16} color="rgba(255,255,255,0.9)" />
                      <Text className="font-body-medium text-sm text-white/90">
                        {c.name}
                      </Text>
                    </View>
                  ))}
                </View>
              </GlassCard>
            ) : null}

            {data.languages.length ? (
              <GlassCard className="mt-lg flex-row items-center gap-sm p-lg">
                <Icon name="translate" size={20} color="rgba(255,255,255,0.9)" />
                <Text className="flex-1 font-body text-sm text-white/90">
                  Speaks {data.languages.join(", ")}
                </Text>
              </GlassCard>
            ) : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: bottomInset }}>
            <Button
              label="Consult on WhatsApp"
              icon="chat"
              variant="container"
              onPress={() =>
                navigation.navigate("WhatsAppPreview", {
                  doctorId: data.id,
                  ...(data.categories[0]?.id
                    ? { categoryId: data.categories[0].id }
                    : {}),
                })
              }
            />
          </View>
        </View>
      )}
    </Screen>
  );
}

function SectionTitle({
  icon,
  text,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  text: string;
}) {
  return (
    <View className="flex-row items-center gap-xs">
      <Icon name={icon} size={20} />
      <Text className="font-title text-lg text-white">{text}</Text>
    </View>
  );
}

function Badge({ text }: { text: string }) {
  return (
    <View className="rounded-full border border-white/30 bg-white/20 px-sm py-1">
      <Text className="font-label text-xs text-white">{text}</Text>
    </View>
  );
}

function Stat({
  icon,
  value,
  label,
  tint = "rgba(255,255,255,0.9)",
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  value: string;
  label: string;
  tint?: string;
}) {
  return (
    <GlassCard className="flex-1 items-center gap-xs p-md">
      <Icon name={icon} size={24} color={tint} />
      <Text className="font-headline text-xl text-white">{value}</Text>
      <Text className="font-body text-xs text-white/70">{label}</Text>
    </GlassCard>
  );
}
