import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  useAnimatedReaction,
  withTiming,
} from "react-native-reanimated";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Field } from "../../components/Field";
import { ChipRow, type Chip } from "../../components/ChipRow";
import { Icon } from "../../components/Icon";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { LoadingState, ErrorState, EmptyState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { listCategories, listDoctors, type Doctor } from "../../api/catalog";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { ConsultStackParamList } from "../../navigation/types";
import { useT } from "../../i18n";

type Props = NativeStackScreenProps<ConsultStackParamList, "Consult">;

const FIELD_MAX = 64;
/** Distance (px) over which the search icon fades in as the header scrolls away. */
const ICON_FADE = 88;

export function ConsultScreen({ navigation }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [iconActive, setIconActive] = useState(false);
  const debouncedQuery = useDebouncedValue(query);
  const bottomInset = useTabBarContentInset();
  const t = useT();

  const scrollY = useSharedValue(0);
  const searchReveal = useSharedValue(0);

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = Math.max(0, event.contentOffset.y);
    },
  });

  useAnimatedReaction(
    () => scrollY.value > 36,
    (active, prev) => {
      if (active !== prev) runOnJS(setIconActive)(active);
    },
  );

  useAnimatedReaction(
    () => scrollY.value < 10,
    (atTop, prev) => {
      if (atTop && prev === false) runOnJS(closeSearch)();
    },
  );

  useEffect(() => {
    searchReveal.value = withTiming(searchOpen ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [searchOpen, searchReveal]);

  const searchIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [16, ICON_FADE], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(scrollY.value, [16, ICON_FADE], [0.86, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  const overlayFieldStyle = useAnimatedStyle(() => ({
    opacity: interpolate(searchReveal.value, [0, 0.4, 1], [0, 0.55, 1]),
    maxHeight: interpolate(searchReveal.value, [0, 1], [0, FIELD_MAX]),
    marginTop: interpolate(searchReveal.value, [0, 1], [0, 10]),
    overflow: "hidden" as const,
  }));

  const categories = useAsyncData(() => listCategories(), []);
  const doctors = useAsyncData(
    () =>
      listDoctors({
        q: debouncedQuery || undefined,
        category: category === "all" ? undefined : category,
      }),
    [debouncedQuery, category],
    { refetchOnFocus: true },
  );

  const chips: Chip[] = useMemo(
    () => [
      { label: t("allExperts"), value: "all" },
      ...(categories.data?.items ?? []).map((c) => ({ label: c.name, value: c.slug })),
    ],
    [categories.data, t],
  );

  const listHeader = (
    <View style={{ paddingBottom: 8 }}>
      <Text className="font-body text-base text-white/80">
        {t("consultIntro")}
      </Text>
      <Text className="mt-xs font-body text-xs text-white/60">{t("consultDisclaimer")}</Text>
      <View className="mt-sm" style={{ marginHorizontal: -16 }}>
        <ChipRow chips={chips} selected={category} onSelect={setCategory} />
      </View>
      <View className="mt-[10px]">
        <Field
          label=""
          value={query}
          onChangeText={setQuery}
          appearance="solid"
          icon="search"
          placeholder={t("searchExperts")}
        />
      </View>
    </View>
  );

  return (
    <Screen>
      <AppBar onNotifications={() => navigation.navigate("Notifications" as never)} />

      <View className="px-md pb-sm pt-md">
        <View className="flex-row items-center justify-between">
          <Text className="flex-1 font-headline text-2xl text-white">{t("findExperts")}</Text>
          <Animated.View
            pointerEvents={iconActive ? "auto" : "none"}
            style={searchIconStyle}
          >
            <Pressable
              onPress={() => setSearchOpen((open) => !open)}
              hitSlop={8}
              className="ml-sm h-10 w-10 items-center justify-center rounded-full border border-white bg-white"
            >
              <Icon name={searchOpen ? "close" : "search"} size={20} color="#063544" />
            </Pressable>
          </Animated.View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {/* Overlay search — only when scrolled. Absolute so it doesn't shove the list. */}
        <Animated.View
          pointerEvents={searchOpen ? "auto" : "none"}
          style={[
            overlayFieldStyle,
            { position: "absolute", left: 16, right: 16, top: 0, zIndex: 20 },
          ]}
        >
          <Field
            label=""
            value={query}
            onChangeText={setQuery}
            appearance="solid"
            icon="search"
            placeholder={t("searchExperts")}
          />
        </Animated.View>

      {doctors.error ? (
        <ErrorState message={doctors.error.message} onRetry={doctors.refetch} />
      ) : (
        <Animated.FlatList
          data={doctors.initialLoading ? [] : (doctors.data?.items ?? [])}
          keyExtractor={(d: Doctor) => d.id}
          style={{ flex: 1 }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: bottomInset,
            gap: 16,
            flexGrow: 1,
          }}
          ListEmptyComponent={
            doctors.initialLoading ? (
              <LoadingState />
            ) : (
              <EmptyState
                icon="person-search"
                title={t("noExperts")}
                subtitle={t("tryAnother")}
              />
            )
          }
          renderItem={({ item }: { item: Doctor }) => (
            <DoctorCard
              doctor={item}
              onEnquire={() =>
                navigation.navigate("WhatsAppPreview", {
                  doctorId: item.id,
                  ...(item.categories[0]?.id
                    ? { categoryId: item.categories[0].id }
                    : {}),
                })
              }
              onViewProfile={() =>
                navigation.navigate("DoctorProfile", { id: item.id })
              }
            />
          )}
        />
      )}
      </View>
    </Screen>
  );
}

function DoctorCard({
  doctor,
  onEnquire,
  onViewProfile,
}: {
  doctor: Doctor;
  onEnquire: () => void;
  onViewProfile: () => void;
}) {
  const t = useT();
  return (
    <GlassCard className="gap-lg p-lg">
      <View className="flex-row gap-lg">
        <Avatar name={doctor.name} uri={doctor.photoUrl} version={doctor.updatedAt} size={96} rounded={20} />
        <View className="flex-1">
          <View className="flex-row items-start justify-between">
            <View className="flex-1 pr-sm">
              <Text className="font-title text-lg text-white">{doctor.name}</Text>
              <Text className="mt-xs font-label text-xs uppercase tracking-wider text-white/80">
                {doctor.categories[0]?.name ?? t("generalConsult")}
              </Text>
            </View>
            <View className="flex-row items-center gap-xs rounded-full border border-white/20 bg-white/20 px-sm py-[2px]">
              <Icon name="star" size={14} color="#fde047" />
              <Text className="font-label text-sm text-white">
                {doctor.rating ? doctor.rating.toFixed(1) : "—"}
              </Text>
            </View>
          </View>

          <View className="mt-sm gap-xs">
            <Row icon="history-edu" text={doctor.qualification} />
            <Row icon="workspace-premium" text={t("yrsExperience", { n: doctor.experienceYears })} />
            {doctor.languages.length ? (
              <Row icon="translate" text={doctor.languages.join(", ")} />
            ) : null}
          </View>
        </View>
      </View>

      <View className="gap-md">
        <Button
          label={t("whatsappEnquiry")}
          icon="chat"
          variant="primary"
          onPress={onEnquire}
        />
        <Button label={t("viewProfile")} variant="outline" onPress={onViewProfile} />
      </View>
    </GlassCard>
  );
}

function Row({ icon, text }: { icon: Parameters<typeof Icon>[0]["name"]; text: string }) {
  return (
    <View className="flex-row items-center gap-xs">
      <Icon name={icon} size={16} color="rgba(255,255,255,0.9)" />
      <Text className="flex-1 font-body text-sm text-white/90">{text}</Text>
    </View>
  );
}
