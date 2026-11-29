import { CvReview } from '../../types';

const KEY = 'career_os_v5_cv_reviews';

export function readCvReviews(): CvReview[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as CvReview[]) : [];
  } catch {
    return [];
  }
}

export function saveCvReview(input: Omit<CvReview, 'id' | 'createdAt'>): CvReview {
  const review: CvReview = { ...input, id: `REV-${Date.now().toString(36).toUpperCase()}`, createdAt: new Date().toISOString() };
  const list = [review, ...readCvReviews()].slice(0, 30);
  localStorage.setItem(KEY, JSON.stringify(list));
  return review;
}

export function updateCvReview(id: string, patch: Partial<CvReview>): void {
  const list = readCvReviews().map((r) => (r.id === id ? { ...r, ...patch } : r));
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function deleteCvReview(id: string): void {
  localStorage.setItem(KEY, JSON.stringify(readCvReviews().filter((r) => r.id !== id)));
}
