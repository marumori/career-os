import { getValidAccessToken, saveGoogleConnection } from './oauth';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  modifiedTime?: string;
}

export function parseDriveFileId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
  if (fileMatch) return fileMatch[1];
  const docMatch = trimmed.match(/\/document\/d\/([a-zA-Z0-9-_]+)/);
  if (docMatch) return docMatch[1];
  const openMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/);
  if (openMatch) return openMatch[1];
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) return trimmed;
  return null;
}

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

export async function ensureCareerCvFolder(): Promise<string> {
  const token = await getValidAccessToken();
  const q = encodeURIComponent(
    "name='Career OS CVs' and mimeType='application/vnd.google-apps.folder' and trashed=false"
  );
  const searchRes = await fetch(`${DRIVE_FILES_API}?q=${q}&pageSize=5&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: { id: string; name: string }[] };
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  const createRes = await fetch(`${DRIVE_FILES_API}?fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      name: 'Career OS CVs',
      mimeType: 'application/vnd.google-apps.folder'
    })
  });

  const created = (await createRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !created.id) {
    throw new Error(created.error?.message ?? 'Failed to create Career OS CVs folder in Drive.');
  }

  saveGoogleConnection({ driveConnected: true });
  return created.id;
}

export async function uploadCvFileToDrive(file: File): Promise<DriveFileSummary> {
  const token = await getValidAccessToken();
  const folderId = await ensureCareerCvFolder();

  const metadata = {
    name: file.name,
    mimeType: file.type || 'application/pdf',
    parents: [folderId]
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', file);

  const res = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: form
    }
  );

  const body = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
    modifiedTime?: string;
    error?: { message?: string };
  };

  if (!res.ok || !body.id) {
    throw new Error(body.error?.message ?? 'Failed to upload CV to Google Drive.');
  }

  saveGoogleConnection({ driveConnected: true });

  return {
    id: body.id,
    name: body.name ?? file.name,
    mimeType: body.mimeType ?? (file.type || 'application/pdf'),
    webViewLink: body.webViewLink ?? `https://drive.google.com/file/d/${body.id}/view`,
    modifiedTime: body.modifiedTime
  };
}

export async function listDriveCvFiles(): Promise<DriveFileSummary[]> {
  const token = await getValidAccessToken();
  const q = encodeURIComponent(
    "trashed=false and (mimeType='text/markdown' or mimeType='text/plain' or mimeType='application/pdf' or mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document' or mimeType='application/msword' or mimeType='application/vnd.google-apps.document')"
  );
  const res = await fetch(
    `${DRIVE_FILES_API}?q=${q}&orderBy=modifiedTime desc&pageSize=25&fields=files(id,name,mimeType,webViewLink,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${token}` }
    }
  );

  const body = (await res.json()) as {
    files?: DriveFileSummary[];
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(body.error?.message ?? 'Failed to list CV files from Google Drive.');
  }
  return (body.files ?? []).map((f) => ({
    ...f,
    webViewLink: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`
  }));
}

export async function downloadDriveFileForAts(
  fileId: string,
  mimeType: string,
  fileName: string
): Promise<File> {
  const token = await getValidAccessToken();
  const isGoogleDoc = mimeType === 'application/vnd.google-apps.document';
  const endpoint = isGoogleDoc
    ? `${DRIVE_FILES_API}/${fileId}/export?mimeType=text/plain`
    : `${DRIVE_FILES_API}/${fileId}?alt=media`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error(`Unable to read CV file from Google Drive (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  const resolvedName = isGoogleDoc ? `${fileName.replace(/\.[^.]+$/, '')}.txt` : fileName;
  const resolvedType = isGoogleDoc ? 'text/plain' : mimeType || blob.type || 'application/pdf';
  return new File([blob], resolvedName, { type: resolvedType });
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
