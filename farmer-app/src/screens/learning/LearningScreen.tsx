import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { TutorialThumb } from "../../components/TutorialThumb";
import { Field } from "../../components/Field";
import { ChipRow, type Chip } from "../../components/ChipRow";
import { Icon } from "../../components/Icon";
import { Button } from "../../components/Button";
import { LoadingState, ErrorState, EmptyState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { listCategories, listTutorials, type Tutorial, isVideoCourse, isPdfOnly, lessonResources } from "../../api/catalog";
import { getResumeLesson, type SavedLesson } from "../../lib/learningProgress";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { LearningStackParamList } from "../../navigation/types";
import { useT } from "../../i18n";

type Props = NativeStackScreenProps<LearningStackParamList, "Learning">;

export function LearningScreen({ navigation }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [lastLesson, setLastLesson] = useState<SavedLesson | null>(null);
  const debouncedQuery = useDebouncedValue(query);
  const bottomInset = useTabBarContentInset();
  const t = useT();

  useFocusEffect(
    useCallback(() => {
      void getResumeLesson().then(setLastLesson);
    }, []),
  );

  const categories = useAsyncData(() => listCategories(), []);
  const tutorials = useAsyncData(
    () =>
      listTutorials({
        q: debouncedQuery || undefined,
        category: category === "all" ? undefined : category,
      }),
    [debouncedQuery, category],
    { refetchOnFocus: true },
  );

  const chips: Chip[] = useMemo(
    () => [
      { label: t("allTopics"), value: "all" },
      ...(categories.data?.items ?? []).map((c) => ({ label: c.name, value: c.slug })),
    ],
    [categories.data, t],
  );

  const items = tutorials.data?.items ?? [];
  const videos = items.filter(isVideoCourse);
  const pdfs = items.filter(isPdfOnly);
  const featured =
    lastLesson ?? (videos[0] ? tutorialAsSavedLesson(videos[0]) : null);

  return (
    <Screen contentBottomInset={0}>
      <AppBar onNotifications={() => navigation.navigate("Notifications" as never)} />

      <View className="px-md pb-sm pt-md">
        <Field
          label=""
          value={query}
          onChangeText={setQuery}
          appearance="solid"
          icon="search"
          placeholder={t("searchCourses")}
        />
      </View>

      <ChipRow chips={chips} selected={category} onSelect={setCategory} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: bottomInset,
          gap: 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        {featured ? (
          <ResumeLessonCard
            lesson={featured}
            onResume={() => navigation.navigate("VideoDetail", { id: featured.id })}
          />
        ) : null}

        {tutorials.initialLoading ? (
          <LoadingState />
        ) : tutorials.error ? (
          <ErrorState message={tutorials.error.message} onRetry={tutorials.refetch} />
        ) : items.length === 0 ? (
          featured ? null : (
            <EmptyState
              icon="video-library"
              title={t("noTutorials")}
              subtitle={t("tryAnother")}
            />
          )
        ) : (
          <>
            <View className="gap-md">
              <View className="flex-row items-center justify-between">
                <Text className="font-title text-lg text-white">{t("videoCourses")}</Text>
                <Pressable
                  onPress={() => navigation.navigate("VideoCourses")}
                  className="flex-row items-center gap-xs"
                  hitSlop={8}
                >
                  <Text className="font-label text-sm text-white/90">{t("seeAll")}</Text>
                  <Icon name="arrow-forward" size={14} color="rgba(255,255,255,0.9)" />
                </Pressable>
              </View>
              {videos.length === 0 ? (
                <Text className="font-body text-sm text-white/60">
                  {t("noVideos")}
                </Text>
              ) : (
                videos.map((item) => (
                  <TutorialCard
                    key={item.id}
                    tutorial={item}
                    onPress={() => navigation.navigate("VideoDetail", { id: item.id })}
                  />
                ))
              )}
            </View>

            <View className="gap-md">
              <Text className="font-title text-lg text-white">{t("downloadable")}</Text>
              {pdfs.length === 0 ? (
                <Text className="font-body text-sm text-white/60">
                  {t("noPdfs")}
                </Text>
              ) : (
                pdfs.map((item) => (
                  <PdfResourceRow
                    key={item.id}
                    tutorial={item}
                    onPress={() => {
                      if (lessonResources(item).length > 1) {
                        navigation.navigate("VideoDetail", { id: item.id });
                        return;
                      }
                      const url = item.pdfUrl;
                      if (url) void WebBrowser.openBrowserAsync(url);
                    }}
                  />
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function tutorialAsSavedLesson(tutorial: Tutorial): SavedLesson {
  return {
    id: tutorial.id,
    title: tutorial.title,
    categoryName: tutorial.category.name,
    youtubeUrl: tutorial.youtubeUrl,
    pdfUrl: tutorial.pdfUrl,
    openedAt: 0,
    progressPercent: 0,
  };
}

function ResumeLessonCard({
  lesson,
  onResume,
}: {
  lesson: SavedLesson;
  onResume: () => void;
}) {
  const t = useT();
  const pct = Math.max(0, Math.min(100, Math.round(lesson.progressPercent ?? 0)));
  const started = pct > 0;

  return (
    <GlassCard className="flex-col gap-lg p-lg">
      <View className="h-32 overflow-hidden rounded-lg border border-white/10">
        <TutorialThumb
          youtubeUrl={lesson.youtubeUrl}
          pdfUrl={lesson.pdfUrl}
          height={128}
          rounded={0}
        />
      </View>
      <View className="gap-sm">
        <View className="flex-row items-start justify-between gap-sm">
          <View className="min-w-0 flex-1 pr-sm">
            <Text className="font-label text-xs uppercase tracking-wider text-white/80">
              {lesson.categoryName}
            </Text>
            <Text className="mt-1 font-title text-lg text-white">{lesson.title}</Text>
          </View>
          <Text className="font-label text-sm text-white/90">{t("percentDone", { n: pct })}</Text>
        </View>
        <View className="h-2 overflow-hidden rounded-full border border-white/10 bg-white/20">
          <View className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
        </View>
        <Button
          label={started ? t("resumeLesson") : t("startLesson")}
          variant="glass"
          fullWidth={false}
          className="self-start"
          onPress={onResume}
        />
      </View>
    </GlassCard>
  );
}

function TutorialCard({
  tutorial,
  onPress,
}: {
  tutorial: Tutorial;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress}>
      <GlassCard className="overflow-hidden">
        <TutorialThumb
          youtubeUrl={tutorial.youtubeUrl}
          pdfUrl={tutorial.pdfUrl}
          height={176}
          rounded={0}
        />
        <View className="gap-xs p-md">
          <Text className="font-label text-xs uppercase tracking-wider text-white/70">
            {tutorial.category.name}
          </Text>
          <Text numberOfLines={2} className="font-title text-base text-white">
            {tutorial.title}
          </Text>
          <View className="mt-xs flex-row items-center gap-md">
            {lessonResources(tutorial).length > 1 ? (
              <Text className="font-label text-xs text-white/80">
                {lessonResources(tutorial).length} lessons
              </Text>
            ) : null}
            <View className="flex-row items-center gap-xs">
              <Icon name="visibility" size={14} color="rgba(255,255,255,0.8)" />
              <Text className="font-label text-xs text-white/80">
                {tutorial.views} views
              </Text>
            </View>
          </View>
        </View>
      </GlassCard>
    </Pressable>
  );
}

function PdfResourceRow({
  tutorial,
  onPress,
}: {
  tutorial: Tutorial;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress}>
      <GlassCard className="flex-row items-center justify-between p-md">
        <View className="min-w-0 flex-1 flex-row items-center gap-md">
          <View className="h-12 w-12 items-center justify-center rounded-lg border border-red-400/30 bg-red-500/20">
            <Icon name="picture-as-pdf" size={22} color="#fca5a5" />
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={2} className="font-title text-base text-white">
              {tutorial.title}
            </Text>
            <Text className="mt-xs font-label text-xs text-white/70">
              {lessonResources(tutorial).length > 1
                ? `${lessonResources(tutorial).length} PDFs`
                : "PDF"}
            </Text>
          </View>
        </View>
        <View className="ml-sm h-10 w-10 items-center justify-center rounded-full">
          <Icon name="download" size={22} color="rgba(255,255,255,0.9)" />
        </View>
      </GlassCard>
    </Pressable>
  );
}
