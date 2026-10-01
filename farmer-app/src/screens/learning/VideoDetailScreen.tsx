import { useCallback, useEffect, useState } from "react";
import { Pressable, Share, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard, GlassRow } from "../../components/Glass";
import { TutorialThumb } from "../../components/TutorialThumb";
import { Icon } from "../../components/Icon";
import { Button } from "../../components/Button";
import { LoadingState, ErrorState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getTutorial, recordTutorialView, lessonResources, lessonViewOptions } from "../../api/catalog";
import {
  bumpLessonProgress,
  isLessonSaved,
  rememberLesson,
  toggleSavedLesson,
} from "../../lib/learningProgress";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type {
  AppTabParamList,
  LearningStackParamList,
} from "../../navigation/types";

type Props = CompositeScreenProps<
  NativeStackScreenProps<LearningStackParamList, "VideoDetail">,
  BottomTabScreenProps<AppTabParamList>
>;

export function VideoDetailScreen({ navigation, route }: Props) {
  const { id } = route.params;
  const bottomInset = useTabBarContentInset();
  const { data, error, initialLoading, refetch } = useAsyncData(
    () => getTutorial(id),
    [id],
  );
  const [saved, setSaved] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const lessons = data ? lessonResources(data) : [];
  const viewOptions = data ? lessonViewOptions(data, data.title) : [];
  const active = lessons[Math.min(selectedIndex, Math.max(lessons.length - 1, 0))] ?? null;
  const activeHasBoth = Boolean(active?.youtubeUrl && active?.pdfUrl);

  useEffect(() => {
    if (!data) return;
    const lesson = {
      id: data.id,
      title: data.title,
      categoryName: data.category.name,
      youtubeUrl: data.youtubeUrl,
      pdfUrl: data.pdfUrl,
      openedAt: Date.now(),
    };
    void isLessonSaved(data.id).then(setSaved);
    void bumpLessonProgress(data.id).then((progressPercent) =>
      rememberLesson({ ...lesson, progressPercent }),
    );
    void recordTutorialView(data.id).catch(() => {});
  }, [data]);

  useFocusEffect(
    useCallback(() => {
      void isLessonSaved(id).then(setSaved);
    }, [id]),
  );

  const shareLesson = () => {
    if (!data) return;
    const url = data.youtubeUrl || data.pdfUrl || "";
    void Share.share({
      title: data.title,
      message: url
        ? `${data.title} — ${url}\nShared via Matsya Sathi`
        : `${data.title}\nShared via Matsya Sathi`,
    });
  };

  const toggleSave = async () => {
    if (!data) return;
    const nowSaved = await toggleSavedLesson({
      id: data.id,
      title: data.title,
      categoryName: data.category.name,
      youtubeUrl: data.youtubeUrl,
      pdfUrl: data.pdfUrl,
      openedAt: Date.now(),
    });
    setSaved(nowSaved);
  };

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 24 }}>
      <AppBar
        onBack={() => navigation.goBack()}
        onNotifications={() => navigation.navigate("Notifications" as never)}
      />

      {initialLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState message={error?.message} onRetry={refetch} />
      ) : (
        <View className="gap-lg px-md">
          <Pressable
            onPress={() => {
              if (activeHasBoth) return;
              const url = active?.youtubeUrl || active?.pdfUrl;
              if (url) void WebBrowser.openBrowserAsync(url);
            }}
            disabled={activeHasBoth || (!active?.youtubeUrl && !active?.pdfUrl)}
          >
            <GlassCard className="aspect-video overflow-hidden">
              <TutorialThumb
                youtubeUrl={active?.youtubeUrl ?? data.youtubeUrl}
                pdfUrl={active?.pdfUrl ?? data.pdfUrl}
                rounded={0}
              />
            </GlassCard>
          </Pressable>

          <View className="gap-sm">
            <View className="flex-row items-start justify-between gap-sm">
              <Text className="flex-1 font-headline text-2xl text-white">{data.title}</Text>
              <View className="flex-row">
                <Pressable
                  onPress={shareLesson}
                  hitSlop={8}
                  className="h-10 w-10 items-center justify-center rounded-full active:bg-white/10"
                  accessibilityLabel="Share lesson"
                >
                  <Icon name="share" size={22} />
                </Pressable>
                <Pressable
                  onPress={toggleSave}
                  hitSlop={8}
                  className="h-10 w-10 items-center justify-center rounded-full active:bg-white/10"
                  accessibilityLabel={saved ? "Unsave lesson" : "Save lesson"}
                >
                  <Icon name={saved ? "bookmark" : "bookmark-border"} size={22} />
                </Pressable>
              </View>
            </View>
            <View className="flex-row flex-wrap items-center gap-md">
              <View className="rounded-full border border-glass-border bg-glass px-sm py-xs">
                <Text className="font-label text-xs text-white">
                  {data.category.name}
                </Text>
              </View>
              <View className="flex-row items-center gap-xs">
                <Icon name="visibility" size={16} color="rgba(255,255,255,0.8)" />
                <Text className="font-label text-sm text-white/80">
                  {data.views} views
                </Text>
              </View>
            </View>
          </View>

          {viewOptions.some((o) => o.kind === "pdf") || viewOptions.length > 1 ? (
            <View className="gap-sm">
              <Text className="font-title text-lg text-white">
                {viewOptions.some((o) => o.kind === "video") &&
                viewOptions.some((o) => o.kind === "pdf")
                  ? "Watch or download"
                  : viewOptions.some((o) => o.kind === "pdf")
                    ? "Course Materials"
                    : "Lessons"}
              </Text>
              {viewOptions.map((option) => {
                const isPdf = option.kind === "pdf";
                return (
                  <GlassRow
                    key={option.key}
                    onPress={() => {
                      setSelectedIndex(option.lessonIndex);
                      void WebBrowser.openBrowserAsync(option.url);
                    }}
                  >
                    <View
                      className={`mr-md h-12 w-12 items-center justify-center rounded-xl ${
                        isPdf ? "bg-error/20" : "bg-white/10"
                      }`}
                    >
                      <Icon
                        name={isPdf ? "picture-as-pdf" : "play-arrow"}
                        size={22}
                        color={isPdf ? "#ffb4ab" : "#ffffff"}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="font-label text-sm text-white">{option.label}</Text>
                      <Text className="font-body text-xs text-white/70">{option.hint}</Text>
                    </View>
                    <Icon
                      name={isPdf ? "download" : "chevron-right"}
                      size={20}
                      color="rgba(255,255,255,0.7)"
                    />
                  </GlassRow>
                );
              })}
            </View>
          ) : null}

          <GlassCard
            strong
            className="gap-sm overflow-hidden p-lg"
            style={{ borderColor: "rgba(68,216,241,0.3)" }}
          >
            <Text className="font-title text-lg text-white">
              Struggling with your pond?
            </Text>
            <Text className="font-body text-sm text-white/85">
              Speak with our expert ichthyologists for a personalised assessment.
            </Text>
            <Button
              label="Consult Expert"
              icon="arrow-forward"
              iconTrailing
              variant="glass"
              fullWidth={false}
              className="mt-xs self-start"
              onPress={() => navigation.navigate("ConsultTab", { screen: "Consult" })}
            />
          </GlassCard>
        </View>
      )}
    </Screen>
  );
}
