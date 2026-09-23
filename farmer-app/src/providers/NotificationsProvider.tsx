import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, type AppStateStatus } from "react-native";

import {
  listMyNotifications,
  markNotificationsRead,
  type AppNotification,
} from "../api/notifications";
import { selectIsAuthenticated, useAuthStore } from "../store/auth";

/**
 * In-app notification delivery (Stage 12).
 * ----------------------------------------
 * Admins compose broadcasts in the dashboard; this provider is how farmers
 * receive them. It polls `GET /notifications/mine` when the app comes to the
 * foreground (and on a slow timer while it stays open), exposes the unread
 * count for the bell badge, and acknowledges reads. Zero external dependency,
 * zero cost.
 *
 * FUTURE — real push notifications (Firebase Cloud Messaging, free Spark plan):
 *   The backend already calls a disabled `dispatchPush()` hook on every
 *   broadcast (see backend `notifications.push.js`). To add real push:
 *     1. `npx expo install expo-notifications`
 *     2. request permission + get an FCM device token after login
 *     3. POST the token to the backend (new `PATCH /farmers/me/push-token`)
 *     4. handle `Notifications.addNotificationReceivedListener` here by calling
 *        `refresh()` so the badge and list stay in sync
 *   Keep this polling path as the fallback — a farmer may deny the OS prompt.
 *   Do NOT wire FCM now.
 */

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  /** Re-fetch the feed now. */
  refresh: () => Promise<void>;
  /** Mark every notification in the feed as read. */
  markAllRead: () => Promise<void>;
  /** Mark one notification as read. */
  markRead: (id: string) => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(
  undefined,
);

// Light background poll while the app is open and focused.
const FOREGROUND_POLL_MS = 60_000;
// Don't hammer the API if the app flips in/out of foreground rapidly.
const MIN_REFETCH_GAP_MS = 10_000;

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore(selectIsAuthenticated);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastFetch = useRef(0);

  const refresh = useCallback(async () => {
    if (!useAuthStore.getState().token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listMyNotifications();
      setNotifications(res.items);
      setUnreadCount(res.unreadCount);
      lastFetch.current = Date.now();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't load notifications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: now })),
    );
    setUnreadCount(0);
    try {
      const res = await markNotificationsRead();
      setUnreadCount(res.unreadCount);
    } catch {
      refresh();
    }
  }, [refresh]);

  const markRead = useCallback(
    async (id: string) => {
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: now } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        const res = await markNotificationsRead([id]);
        setUnreadCount(res.unreadCount);
      } catch {
        refresh();
      }
    },
    [refresh],
  );

  // Load on sign-in; clear on sign-out.
  useEffect(() => {
    if (isAuthenticated) {
      refresh();
    } else {
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
    }
  }, [isAuthenticated, refresh]);

  // Poll when the app returns to the foreground, plus a slow timer while open.
  useEffect(() => {
    if (!isAuthenticated) return;

    const onAppStateChange = (state: AppStateStatus) => {
      if (
        state === "active" &&
        Date.now() - lastFetch.current > MIN_REFETCH_GAP_MS
      ) {
        refresh();
      }
    };

    const sub = AppState.addEventListener("change", onAppStateChange);
    const timer = setInterval(() => {
      if (AppState.currentState === "active") refresh();
    }, FOREGROUND_POLL_MS);

    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [isAuthenticated, refresh]);

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        refresh,
        markAllRead,
        markRead,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error(
      "useNotifications must be used within a <NotificationsProvider>",
    );
  }
  return ctx;
}
