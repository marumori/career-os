import { getValidAccessToken } from './oauth';

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
export const CAREER_FOLDERS = ['Career OS Backups', 'Career OS CVs'];

export interface DeleteResult {
  trashed: string[];
  failed: string[];
}

/**
 * Moves the user's Career OS Sheet and Career OS Drive folders (backups, CV copies)
 * to their Google Drive trash. Google empties the trash after 30 days, and the
 * user can empty it sooner. Only files Career OS created are touched (drive.file).
 */
export async function trashCareerOsFiles(spreadsheetId: string | null, folderIds: (string | null | undefined)[] = []): Promise<DeleteResult> {
  const token = await getValidAccessToken();
  const auth = { Authorization: `Bearer ${token}` };
  const ids = new Set<string>();
  if (spreadsheetId) ids.add(spreadsheetId);
  for (const f of folderIds) if (f) ids.add(f);
  for (const name of CAREER_FOLDERS) {
    const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const res = await fetch(`${DRIVE}?q=${q}&pageSize=20&fields=files(id)`, { headers: auth });
    if (!res.ok) continue;
    const body = (await res.json()) as { files?: { id: string }[] };
    for (const f of body.files ?? []) ids.add(f.id);
  }
  const result: DeleteResult = { trashed: [], failed: [] };
  for (const id of ids) {
    const res = await fetch(`${DRIVE}/${encodeURIComponent(id)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ trashed: true })
    });
    (res.ok || res.status === 404 ? result.trashed : result.failed).push(id);
  }
  return result;
}
