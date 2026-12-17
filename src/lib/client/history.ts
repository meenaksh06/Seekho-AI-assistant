import type { ErrorType, MisconceptionCategory } from "@/lib/diagnosis/types";
import type { Mastery } from "@/lib/tutor/types";

export interface StoredSession {
  id: string;
  date: string;
  question: string;
  errorType: ErrorType;
  category: MisconceptionCategory | null;
  mastery: Mastery;
  profileId: string | null;
}

const KEY = "mistake-lab:history:v1";

export function loadHistory(): StoredSession[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredSession[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSession(entry: StoredSession) {
  try {
    const list = loadHistory().filter((s) => s.id !== entry.id);
    list.unshift(entry);
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* storage unavailable — history is a convenience, not a requirement */
  }
}

export function clearHistory() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
