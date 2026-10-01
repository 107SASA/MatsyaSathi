import { Pressable, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { LoadingState, ErrorState, EmptyState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useMutation } from "../../hooks/useMutation";
import {
  getCachedMyEnquiries,
  listMyEnquiries,
  rateEnquiry,
  type MyEnquiry,
} from "../../api/catalog";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ProfileStackParamList } from "../../navigation/types";
import { useT } from "../../i18n";

type Props = NativeStackScreenProps<ProfileStackParamList, "ConsultationHistory">;

function formatWhen(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function ConsultationHistoryScreen({ navigation }: Props) {
  const bottomInset = useTabBarContentInset();
  const t = useT();
  const { data, error, initialLoading, refetch } = useAsyncData(
    () => listMyEnquiries({ pageSize: 50 }),
    [],
    { refetchOnFocus: true },
  );
  const rate = useMutation((id: string, stars: number) => rateEnquiry(id, stars), {
    onSuccess: () => refetch(),
  });

  const shown = data ?? getCachedMyEnquiries();
  const items = shown?.items ?? [];

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 16 }}>
      <AppBar title={t("consultationHistory")} onBack={() => navigation.goBack()} />

      {initialLoading && items.length === 0 ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="history"
          title={t("noConsultations")}
          subtitle={t("noConsultationsBody")}
        />
      ) : (
        <View className="gap-md px-md">
          {items.map((item) => (
            <HistoryCard
              key={item.id}
              enquiry={item}
              busy={rate.loading}
              onRate={(stars) => rate.run(item.id, stars)}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

function HistoryCard({
  enquiry,
  busy,
  onRate,
}: {
  enquiry: MyEnquiry;
  busy: boolean;
  onRate: (stars: number) => void;
}) {
  const t = useT();
  return (
    <GlassCard className="gap-md p-lg">
      <View className="flex-row items-center gap-md">
        <Avatar
          name={enquiry.doctor.name}
          uri={enquiry.doctor.photoUrl}
          version={enquiry.doctor.updatedAt}
          size={56}
          rounded={16}
        />
        <View className="min-w-0 flex-1">
          <Text className="font-title text-base text-white">{enquiry.doctor.name}</Text>
          <Text className="font-label text-xs uppercase tracking-wider text-white/70">
            {enquiry.category?.name ?? t("generalConsultation")}
          </Text>
          <Text className="mt-xs font-body text-xs text-white/60">
            {formatWhen(enquiry.createdAt)}
          </Text>
        </View>
      </View>

      <View>
        <Text className="mb-xs font-label text-xs text-white/70">
          {enquiry.rating ? t("yourRating") : t("rateConsultation")}
        </Text>
        <View className="flex-row gap-xs">
          {[1, 2, 3, 4, 5].map((star) => {
            const filled = (enquiry.rating ?? 0) >= star;
            return (
              <Pressable
                key={star}
                disabled={busy}
                onPress={() => onRate(star)}
                hitSlop={4}
                accessibilityLabel={`Rate ${star} star${star === 1 ? "" : "s"}`}
              >
                <Icon
                  name={filled ? "star" : "star-border"}
                  size={28}
                  color={filled ? "#fde047" : "rgba(255,255,255,0.45)"}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {enquiry.prescriptionUrl ? (
        <Pressable
          onPress={() => WebBrowser.openBrowserAsync(enquiry.prescriptionUrl!)}
          className="flex-row items-center justify-center gap-sm rounded-xl bg-white px-md py-sm active:opacity-80"
        >
          <Icon name="description" size={18} color="#063544" />
          <Text className="font-label text-sm" style={{ color: "#063544" }}>
            {t("viewPrescription")}
          </Text>
        </Pressable>
      ) : null}
    </GlassCard>
  );
}
