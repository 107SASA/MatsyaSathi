import { apiFetch, type Paginated } from "../lib/api";

export type NotificationAudience = "ALL" | "FARMERS" | "DOCTORS";

/** One admin broadcast as it appears in the farmer's in-app feed. */
export interface AppNotification {
  id: string;
  title: string;
  body: string;
  audience: NotificationAudience;
  /** Geo-targeting the broadcast was sent with (null = not targeted on that axis). */
  state: string | null;
  district: string | null;
  sentAt: string;
  createdAt: string;
  /** ISO timestamp once this farmer has seen it, else null. */
  readAt: string | null;
}

export interface MyNotifications extends Paginated<AppNotification> {
  unreadCount: number;
}

/** GET /notifications/mine — the feed + unread count. Polled on app foreground. */
export function listMyNotifications(params: { page?: number } = {}) {
  return apiFetch<MyNotifications>("/notifications/mine", {
    query: { page: params.page, pageSize: 30 },
  });
}

/**
 * POST /notifications/mine/read — acknowledge notifications. Pass ids to mark
 * specific ones, or omit to mark the whole feed read.
 */
export function markNotificationsRead(ids?: string[]) {
  return apiFetch<{ unreadCount: number }>("/notifications/mine/read", {
    method: "POST",
    body: ids && ids.length ? { ids } : {},
  });
}
