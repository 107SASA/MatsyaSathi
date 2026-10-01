import * as SecureStore from "expo-secure-store";

const LAST_KEY = "matsya.lastLesson";
const SAVED_KEY = "matsya.savedLessons";
const PROGRESS_KEY = "matsya.lessonProgress";

export type SavedLesson = {
  id: string;
  title: string;
  categoryName: string;
  youtubeUrl: string | null;
  pdfUrl: string | null;
  openedAt: number;
  progressPercent?: number;
};

const storeOpts = { keychainAccessible: SecureStore.WHEN_UNLOCKED };

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(value), storeOpts);
  } catch {
    /* best-effort */
  }
}

export async function getLessonProgress(id: string): Promise<number> {
  const map = await readJson<Record<string, number>>(PROGRESS_KEY, {});
  const n = Number(map[id]);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

/** First open starts the bar; later opens advance it without hitting 100. */
export async function bumpLessonProgress(id: string): Promise<number> {
  const map = await readJson<Record<string, number>>(PROGRESS_KEY, {});
  const current = Number(map[id]) || 0;
  const next = current <= 0 ? 35 : Math.min(95, current + 12);
  map[id] = next;
  await writeJson(PROGRESS_KEY, map);
  return next;
}

export async function rememberLesson(lesson: SavedLesson): Promise<void> {
  const progressPercent =
    lesson.progressPercent ?? (await getLessonProgress(lesson.id));
  await writeJson(LAST_KEY, { ...lesson, progressPercent });
}

export async function getLastLesson(): Promise<SavedLesson | null> {
  const parsed = await readJson<SavedLesson | null>(LAST_KEY, null);
  return parsed?.id ? parsed : null;
}

let savedLessonsCache: SavedLesson[] | null = null;

export async function getSavedLessons(): Promise<SavedLesson[]> {
  if (savedLessonsCache) return savedLessonsCache;
  const list = await readJson<SavedLesson[]>(SAVED_KEY, []);
  savedLessonsCache = Array.isArray(list) ? list.filter((l) => l?.id) : [];
  return savedLessonsCache;
}

export async function isLessonSaved(id: string): Promise<boolean> {
  const list = await getSavedLessons();
  return list.some((l) => l.id === id);
}

/**
 * Featured / resume card: last opened lesson, independent of bookmarks.
 */
export async function getResumeLesson(): Promise<SavedLesson | null> {
  const last = await getLastLesson();
  if (!last?.id) return null;
  const progressPercent = last.progressPercent ?? (await getLessonProgress(last.id));
  return { ...last, progressPercent };
}

/** Returns true when the lesson is now saved. */
export async function toggleSavedLesson(lesson: SavedLesson): Promise<boolean> {
  const list = await getSavedLessons();
  const exists = list.some((l) => l.id === lesson.id);
  if (exists) {
    const next = list.filter((l) => l.id !== lesson.id);
    savedLessonsCache = next;
    await writeJson(SAVED_KEY, next);
    return false;
  }
  const next = [lesson, ...list].slice(0, 40);
  savedLessonsCache = next;
  await writeJson(SAVED_KEY, next);
  await rememberLesson(lesson);
  return true;
}
