import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { TutorialThumb } from "../../components/TutorialThumb";
import { Icon } from "../../components/Icon";
import { EmptyState } from "../../components/states";
import {
  getSavedLessons,
  toggleSavedLesson,
  type SavedLesson,
} from "../../lib/learningProgress";
import { useTabBarContentInset } from "../../navigation/tabBarMetrics";
import type { AppTabParamList, ProfileStackParamList } from "../../navigation/types";

type Props = CompositeScreenProps<
  NativeStackScreenProps<ProfileStackParamList, "SavedLessons">,
  BottomTabScreenProps<AppTabParamList>
>;

export function SavedLessonsScreen({ navigation }: Props) {
  const bottomInset = useTabBarContentInset();
  const [lessons, setLessons] = useState<SavedLesson[]>([]);

  const reload = useCallback(() => {
    void getSavedLessons().then(setLessons);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const unsave = async (lesson: SavedLesson) => {
    await toggleSavedLesson(lesson);
    reload();
  };

  return (
    <Screen scroll contentBottomInset={bottomInset} contentStyle={{ gap: 16 }}>
      <AppBar title="Saved Lessons" onBack={() => navigation.goBack()} />

      {lessons.length === 0 ? (
        <EmptyState
          icon="bookmark-border"
          title="No saved lessons"
          subtitle="Tap the bookmark on a tutorial to keep it here."
        />
      ) : (
        <View className="gap-md px-md">
          {lessons.map((lesson) => (
            <Pressable
              key={lesson.id}
              onPress={() =>
                navigation.navigate("LearningTab", {
                  screen: "VideoDetail",
                  params: { id: lesson.id },
                })
              }
            >
              <GlassCard className="overflow-hidden">
                <TutorialThumb
                  youtubeUrl={lesson.youtubeUrl}
                  pdfUrl={lesson.pdfUrl}
                  height={140}
                  rounded={0}
                />
                <View className="flex-row items-center gap-sm p-md">
                  <View className="min-w-0 flex-1">
                    <Text className="font-label text-xs uppercase tracking-wider text-white/70">
                      {lesson.categoryName}
                    </Text>
                    <Text numberOfLines={2} className="mt-xs font-title text-base text-white">
                      {lesson.title}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => unsave(lesson)}
                    hitSlop={8}
                    className="h-10 w-10 items-center justify-center rounded-full active:bg-white/10"
                    accessibilityLabel="Remove from saved"
                  >
                    <Icon name="bookmark" size={22} />
                  </Pressable>
                </View>
              </GlassCard>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
