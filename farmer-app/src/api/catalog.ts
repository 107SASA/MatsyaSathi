import { apiFetch, type Paginated } from "../lib/api";

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export interface Category {
  id: string;
  name: string;
  slug: string;
  doctorCount: number;
  tutorialCount: number;
}

export function listCategories() {
  return apiFetch<Paginated<Category>>("/categories", {
    auth: false,
    query: { pageSize: 100 },
  });
}

// ---------------------------------------------------------------------------
// Doctors
// ---------------------------------------------------------------------------
export interface Doctor {
  id: string;
  name: string;
  qualification: string;
  registrationNumber?: string | null;
  experienceYears: number;
  about: string | null;
  photoUrl: string | null;
  languages: string[];
  isActive: boolean;
  rating: number;
  updatedAt: string;
  categories: { id: string; name: string; slug: string }[];
}

export function listDoctors(params: { q?: string; category?: string; page?: number } = {}) {
  return apiFetch<Paginated<Doctor>>("/doctors", {
    auth: false,
    query: { q: params.q, category: params.category, page: params.page, pageSize: 20 },
  });
}

export function getDoctor(id: string) {
  return apiFetch<Doctor>(`/doctors/${id}`, { auth: false });
}

// ---------------------------------------------------------------------------
// Tutorials
// ---------------------------------------------------------------------------
export interface TutorialResource {
  id: string;
  title: string | null;
  youtubeUrl: string | null;
  pdfUrl: string | null;
  sortOrder: number;
}

export interface Tutorial {
  id: string;
  title: string;
  categoryId: string;
  youtubeUrl: string | null;
  pdfUrl: string | null;
  views: number;
  createdAt: string;
  category: { id: string; name: string; slug: string };
  resources?: TutorialResource[];
}

export function lessonResources(tutorial: Tutorial): TutorialResource[] {
  if (tutorial.resources?.length) return tutorial.resources;
  if (tutorial.youtubeUrl || tutorial.pdfUrl) {
    return [
      {
        id: tutorial.id,
        title: tutorial.title,
        youtubeUrl: tutorial.youtubeUrl,
        pdfUrl: tutorial.pdfUrl,
        sortOrder: 0,
      },
    ];
  }
  return [];
}

export function isVideoCourse(tutorial: Tutorial) {
  return lessonResources(tutorial).some((r) => r.youtubeUrl);
}

export function isPdfOnly(tutorial: Tutorial) {
  const items = lessonResources(tutorial);
  return items.some((r) => r.pdfUrl) && !items.some((r) => r.youtubeUrl);
}

export type LessonViewOption = {
  key: string;
  kind: "video" | "pdf";
  label: string;
  hint: string;
  url: string;
  lessonIndex: number;
};

/** One row per watchable/downloadable link — a lesson with both URLs becomes two choices. */
export function lessonViewOptions(
  tutorial: Tutorial,
  courseTitle?: string,
): LessonViewOption[] {
  const lessons = lessonResources(tutorial);
  const options: LessonViewOption[] = [];
  lessons.forEach((lesson, index) => {
    const base =
      lesson.title?.trim() ||
      (lessons.length > 1 ? `Lesson ${index + 1}` : courseTitle?.trim() || tutorial.title);
    if (lesson.youtubeUrl) {
      options.push({
        key: `${lesson.id}-video`,
        kind: "video",
        label: lessons.length > 1 || lesson.pdfUrl ? `${base} · Video` : base,
        hint: "Tap to watch",
        url: lesson.youtubeUrl,
        lessonIndex: index,
      });
    }
    if (lesson.pdfUrl) {
      options.push({
        key: `${lesson.id}-pdf`,
        kind: "pdf",
        label: lessons.length > 1 || lesson.youtubeUrl ? `${base} · PDF` : "Resource guide",
        hint: "Tap to open the PDF",
        url: lesson.pdfUrl,
        lessonIndex: index,
      });
    }
  });
  return options;
}

export function listTutorials(
  params: { q?: string; category?: string; page?: number; pageSize?: number } = {},
) {
  return apiFetch<Paginated<Tutorial>>("/tutorials", {
    auth: false,
    query: {
      q: params.q,
      category: params.category,
      page: params.page,
      pageSize: params.pageSize ?? 20,
    },
  });
}

export function getTutorial(id: string) {
  return apiFetch<Tutorial>(`/tutorials/${id}`, { auth: false });
}

export function recordTutorialView(id: string) {
  return apiFetch<{ ok: boolean; views: number }>(`/tutorials/${id}/view`, {
    method: "POST",
  });
}

// ---------------------------------------------------------------------------
// Enquiries
// ---------------------------------------------------------------------------
export interface Enquiry {
  id: string;
  farmerId: string;
  doctorId: string;
  categoryId: string | null;
  messagePreview: string;
  createdAt: string;
}

export function createEnquiry(body: {
  doctorId: string;
  categoryId?: string;
  messagePreview?: string;
}) {
  return apiFetch<Enquiry>("/enquiries", { method: "POST", body });
}

export interface MyEnquiry {
  id: string;
  doctorId: string;
  categoryId: string | null;
  messagePreview: string;
  rating: number | null;
  prescriptionUrl: string | null;
  prescriptionFileName: string | null;
  prescribedAt: string | null;
  createdAt: string;
  doctor: {
    id: string;
    name: string;
    photoUrl: string | null;
    qualification: string;
    rating: number;
    updatedAt: string;
  };
  category: { id: string; name: string; slug: string } | null;
}

let myEnquiriesCache: Paginated<MyEnquiry> | null = null;
let myEnquiriesTotal: number | null = null;

/** Full history list from the last page-sized fetch. */
export function getCachedMyEnquiries() {
  return myEnquiriesCache;
}

/** Count from any history fetch, including the one-row profile lookup. */
export function getCachedEnquiryTotal() {
  return myEnquiriesTotal;
}

export function listMyEnquiries(params: { page?: number; pageSize?: number } = {}) {
  const pageSize = params.pageSize ?? 50;
  return apiFetch<Paginated<MyEnquiry>>("/enquiries/mine", {
    query: { page: params.page, pageSize },
  }).then((res) => {
    myEnquiriesTotal = res.total;
    if (pageSize > 1) myEnquiriesCache = res;
    return res;
  });
}

export function rateEnquiry(id: string, rating: number) {
  return apiFetch<MyEnquiry>(`/enquiries/${id}/rating`, {
    method: "PATCH",
    body: { rating },
  });
}
