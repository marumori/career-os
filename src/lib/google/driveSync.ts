import { getValidAccessToken, saveGoogleConnection } from './oauth';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export async function createCareerDriveFolder(name = 'Career OS Backups'): Promise<{
  folderId: string;
  folderName: string;
  folderUrl: string;
}> {
  const token = await getValidAccessToken();
  const res = await fetch(`${DRIVE_FILES_API}?fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });

  const body = (await res.json()) as {
    id?: string;
    name?: string;
    webViewLink?: string;
    error?: { message?: string };
  };

  if (!res.ok || !body.id) {
    throw new Error(body.error?.message ?? 'Failed to create Google Drive folder.');
  }

  const folderUrl = body.webViewLink ?? `https://drive.google.com/drive/folders/${body.id}`;
  saveGoogleConnection({
    driveConnected: true,
    driveFolderId: body.id,
    driveFolderName: body.name ?? name,
    driveFolderUrl: folderUrl
  });

  return {
    folderId: body.id,
    folderName: body.name ?? name,
    folderUrl
  };
}

export async function uploadSnapshotToDrive(
  folderId: string,
  jsonSnapshot: string
): Promise<{ fileId: string; fileName: string; backedUpAt: string }> {
  const token = await getValidAccessToken();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const fileName = `career-os-snapshot-${stamp}.json`;

  const boundary = `career_os_boundary_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId]
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    jsonSnapshot,
    `--${boundary}--`
  ].join('\r\n');

  const res = await fetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': `multipart/related; boundary=${boundary}`
    },
    body: multipartBody
  });

  const body = (await res.json()) as {
    id?: string;
    name?: string;
    error?: { message?: string };
  };

  if (!res.ok || !body.id) {
    throw new Error(body.error?.message ?? 'Failed to upload JSON snapshot to Google Drive.');
  }

  const backedUpAt = new Date().toISOString();
  saveGoogleConnection({
    lastBackupAt: backedUpAt,
    lastSyncDirection: 'backup'
  });

  return { fileId: body.id, fileName: body.name ?? fileName, backedUpAt };
}
