/**
 * Per-job application kits (tailored CV, cover letter, second opinion), kept in
 * this browser. One kit per CV version and job; edits save as you type.
 */
export interface ApplicationKit {
  id: string;
  cvId: string;
  cvLabel: string;
  /** "Title @ Company", or '' when no job was chosen. */
  jobLabel: string;
  jobId?: string;
  /** The AI's whole answer for the tailored CV, or the CV the user pasted/edited. */
  tailoredCv: string;
  coverLetter: string;
  secondOpinion: string;
  createdAt: string;
  updatedAt: string;
  driveUrl?: string;
}

const KEY = 'career_os_v7_application_kits';
const MAX_KITS = 40;
const MAX_FIELD = 60000;

export function readKits(): ApplicationKit[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as ApplicationKit[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list: ApplicationKit[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_KITS)));
  } catch {
    /* storage full: keep working in memory */
  }
}

export function findKit(cvId: string, jobLabel: string): ApplicationKit | null {
  return readKits().find((k) => k.cvId === cvId && k.jobLabel === jobLabel) ?? null;
}

export function newKit(cvId: string, cvLabel: string, jobLabel: string, jobId?: string, now = new Date()): ApplicationKit {
  const at = now.toISOString();
  return {
    id: `KIT-${now.getTime().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    cvId,
    cvLabel,
    jobLabel,
    jobId,
    tailoredCv: '',
    coverLetter: '',
    secondOpinion: '',
    createdAt: at,
    updatedAt: at
  };
}

export function isEmptyKit(k: ApplicationKit): boolean {
  return !k.tailoredCv.trim() && !k.coverLetter.trim() && !k.secondOpinion.trim();
}

/** Saves a kit (newest first). An empty kit is not stored. */
export function saveKit(kit: ApplicationKit, now = new Date()): ApplicationKit {
  const saved: ApplicationKit = {
    ...kit,
    tailoredCv: kit.tailoredCv.slice(0, MAX_FIELD),
    coverLetter: kit.coverLetter.slice(0, MAX_FIELD),
    secondOpinion: kit.secondOpinion.slice(0, MAX_FIELD),
    updatedAt: now.toISOString()
  };
  const rest = readKits().filter((k) => k.id !== kit.id);
  write(isEmptyKit(saved) ? rest : [saved, ...rest]);
  return saved;
}

export function deleteKit(id: string): void {
  write(readKits().filter((k) => k.id !== id));
}
