import { Pressable, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { TutorialThumb } from "../../components/TutorialThumb";
import { Icon } from "../../components/Icon";
import { LoadingState, ErrorState, EmptyState } from "../../components/states";
import { useAsyncData } from "../../hooks/useAsyncData";
import { listTutorials, type Tutorial, isVideoCourse, lessonResources } from "../../api/catalog";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { LearningStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<LearningStackParamList, "VideoCourses">;

export function VideoCoursesScreen({ navigation }: Props) {
  const bottomInset = useTabBarContentInset();
  const tutorials = useAsyncData(
    () => listTutorials({ page: 1, pageSize: 100 }),
    [],
    { refetchOnFocus: true },
  );

  const videos = (tutorials.data?.items ?? []).filter(isVideoCourse);

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 16 }}>
      <AppBar
        title="Video Courses"
        onBack={() => navigation.goBack()}
        onNotifications={() => navigation.navigate("Notifications" as never)}
      />

      {tutorials.initialLoading ? (
        <LoadingState />
      ) : tutorials.error ? (
        <ErrorState message={tutorials.error.message} onRetry={tutorials.refetch} />
      ) : videos.length === 0 ? (
        <EmptyState
          icon="video-library"
          title="No video courses"
          subtitle="New lessons will show up here when they are published."
        />
      ) : (
        <View className="gap-md px-md">
          {videos.map((item) => (
            <TutorialCard
              key={item.id}
              tutorial={item}
              onPress={() => navigation.navigate("VideoDetail", { id: item.id })}
            />
          ))}
        </View>
      )}
    </Screen>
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
