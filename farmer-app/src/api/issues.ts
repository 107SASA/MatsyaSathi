import { apiFetch } from "../lib/api";

export function reportIssue(message: string) {
  return apiFetch<{ id: string; message: string; createdAt: string }>("/farmer-issues", {
    method: "POST",
    body: { message },
  });
}
