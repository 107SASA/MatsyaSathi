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
import { pushNativeAvailable, syncPushToken } from "../lib/push";

/**
 * Notification delivery.
 * ---------------------
 * Admins compose broadcasts in the dashboard. This provider:
 *   - registers an Expo push token so the OS can deliver them when the app
 *     is closed (requires a dev/store build, not Expo Go)
 *   - polls `GET /notifications/mine` on foreground as the in-app fallback
 *   - refreshes the badge when a push arrives while the app is open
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

  // Load on sign-in; clear on sign-out. Also register for OS push.
  useEffect(() => {
    if (isAuthenticated) {
      refresh();
      void syncPushToken();
    } else {
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
    }
  }, [isAuthenticated, refresh]);

  // Keep the in-app list in sync when a push arrives with the app open.
  useEffect(() => {
    if (!isAuthenticated || !pushNativeAvailable()) return;
    let received: { remove: () => void } | undefined;
    let response: { remove: () => void } | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const Notifications = await import("expo-notifications");
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowAlert: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
            shouldShowBanner: true,
            shouldShowList: true,
          }),
        });
        if (cancelled) return;
        received = Notifications.addNotificationReceivedListener(() => {
          refresh();
        });
        response = Notifications.addNotificationResponseReceivedListener(() => {
          refresh();
        });
      } catch {
        // Native module is absent in Expo Go / web.
      }
    })();

    return () => {
      cancelled = true;
      try {
        received?.remove();
        response?.remove();
      } catch {
        // Listener teardown must not close the app.
      }
    };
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
