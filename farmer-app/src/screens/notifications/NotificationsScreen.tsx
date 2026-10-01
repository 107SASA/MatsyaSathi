import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { Screen } from "../../components/Screen";
import { AppBar } from "../../components/AppBar";
import { GlassCard } from "../../components/Glass";
import { Icon } from "../../components/Icon";
import { LoadingState, ErrorState, EmptyState } from "../../components/states";
import { useNotifications } from "../../providers/NotificationsProvider";
import type { AppNotification } from "../../api/notifications";
import type { RootStackParamList } from "../../navigation/types";
import { useT } from "../../i18n";

type Props = NativeStackScreenProps<RootStackParamList, "Notifications">;

/** Relative "2h ago" / "3d ago" — no date lib needed. */
function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationsScreen({ navigation }: Props) {
  const { notifications, loading, error, refresh, markAllRead } =
    useNotifications();
  const t = useT();
  const [refreshing, setRefreshing] = useState(false);

  // Which items were unread when the screen opened — kept so the "New" accent
  // survives the mark-all-read call below.
  const newIds = useRef<Set<string>>(new Set());
  const marked = useRef(false);

  const onPullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  // Pull the freshest feed when the centre opens.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Once the feed has settled, snapshot the unread ids and acknowledge them so
  // the app-bar badge clears.
  useEffect(() => {
    if (marked.current || loading) return;
    marked.current = true;
    const unread = notifications.filter((n) => !n.readAt).map((n) => n.id);
    newIds.current = new Set(unread);
    if (unread.length) markAllRead();
  }, [loading, notifications, markAllRead]);

  return (
    <Screen>
      <AppBar title={t("notifications")} onBack={() => navigation.goBack()} />

      {loading && notifications.length === 0 ? (
        <LoadingState />
      ) : error && notifications.length === 0 ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(n) => n.id}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onPullRefresh}
              tintColor="#ffffff"
              colors={["#ffffff"]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="notifications-none"
              title={t("noNotifications")}
              subtitle={t("noNotificationsBody")}
            />
          }
          renderItem={({ item }) => (
            <NotificationCard
              notification={item}
              isNew={newIds.current.has(item.id)}
            />
          )}
        />
      )}
    </Screen>
  );
}

function NotificationCard({
  notification,
  isNew,
}: {
  notification: AppNotification;
  isNew: boolean;
}) {
  const region = [notification.district, notification.state]
    .filter(Boolean)
    .join(", ");

  return (
    <GlassCard strong={isNew} className="gap-xs p-md">
      <View className="flex-row items-start gap-sm">
        <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-full bg-white/10">
          <Icon name="campaign" size={18} color="rgba(255,255,255,0.9)" />
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-sm">
            {isNew ? (
              <View className="h-2 w-2 rounded-full bg-error" />
            ) : null}
            <Text className="flex-1 font-title text-base text-white">
              {notification.title}
            </Text>
          </View>
          <Text className="mt-xs font-body text-sm text-white/80">
            {notification.body}
          </Text>
          <View className="mt-sm flex-row items-center gap-md">
            <Text className="font-label text-xs text-white/60">
              {timeAgo(notification.sentAt)}
            </Text>
            {region ? (
              <View className="flex-row items-center gap-xs">
                <Icon name="place" size={12} color="rgba(255,255,255,0.6)" />
                <Text className="font-label text-xs text-white/60">{region}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </GlassCard>
  );
}
