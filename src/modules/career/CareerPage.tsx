import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  Plug,
  Save,
  Star,
  Trash2,
  Upload
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { DriveFileSummary } from '../../lib/google/driveSync';
import { EmptyState } from '../../components/StateViews';

export const CareerPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const {
    data,
    activeCvVersions,
    googleConnection,
    isSyncing,
    syncNotice,
    clearSyncNotice,
    uploadCvToDrive,
    linkDriveCv,
    importDriveCvFile,
    listDriveCvs,
    updateCvVersion,
    deleteCvVersion,
    updateCareerProfile
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadFocus, setUploadFocus] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [driveLinkInput, setDriveLinkInput] = useState('');
  const [driveLinkLabel, setDriveLinkLabel] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [driveListError, setDriveListError] = useState<string | null>(null);

  const [profile, setProfile] = useState(data.careerProfile);
  const [profileSaved, setProfileSaved] = useState(false);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    await uploadCvToDrive(selectedFile, uploadLabel || selectedFile.name.replace(/\.[^.]+$/, ''), uploadFocus);
    setSelectedFile(null);
    setUploadLabel('');
    setUploadFocus('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveLinkInput.trim()) return;
    linkDriveCv(driveLinkInput.trim(), driveLinkLabel.trim() || 'Google Drive CV');
    setDriveLinkInput('');
    setDriveLinkLabel('');
  };

  const handleLoadDriveFiles = async () => {
    setLoadingDriveFiles(true);
    setDriveListError(null);
    try {
      const files = await listDriveCvs();
      setDriveFiles(files);
    } catch (err) {
      setDriveListError(err instanceof Error ? err.message : 'Unable to list Google Drive files');
    } finally {
      setLoadingDriveFiles(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateCareerProfile(profile);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isZh ? '個人職涯與 CV 管理' : 'My Career & CV Registry'}
          </h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '上傳 CV 至你自己的 Google Drive、掛接現有 Drive 履歷，並設定 LinkedIn 與求職目標。'
              : 'Upload CVs directly to your Google Drive, attach existing Drive files, and set your career profile.'}
          </p>
        </div>
        {!googleConnection.connected && (
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plug className="h-3.5 w-3.5" />
            <span>{isZh ? '先連接 Google 啟用雲端 CV' : 'Connect Google for Drive CVs'}</span>
          </button>
        )}
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearSyncNotice}
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            {isZh ? '關閉' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* Upload & Import CV */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isZh ? '從電腦上傳 CV 到 Google Drive' : 'Upload CV from Device to Google Drive'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '檔案會直接存到你的 Google Drive「Career OS CVs」資料夾（PDF / DOCX）。'
                  : 'Files upload directly to your Google Drive "Career OS CVs" folder (PDF / DOCX).'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                disabled={!googleConnection.connected || isSyncing}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  if (f && !uploadLabel) {
                    setUploadLabel(f.name.replace(/\.[^.]+$/, ''));
                  }
                }}
                className="block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-600 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-indigo-700 disabled:opacity-50"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                disabled={!googleConnection.connected || isSyncing}
                placeholder={isZh ? '版本名稱（例：Tech Risk v2）' : 'Version label (e.g. Tech Risk v2)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-100"
              />
              <input
                type="text"
                value={uploadFocus}
                onChange={(e) => setUploadFocus(e.target.value)}
                disabled={!googleConnection.connected || isSyncing}
                placeholder={isZh ? '適用方向（選填，例：銀行 2LoD）' : 'Target focus (optional)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={!googleConnection.connected || !selectedFile || isSyncing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>{isZh ? '上傳並登錄 CV 版本' : 'Upload & Register CV'}</span>
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-sky-50 p-2 text-sky-600">
                <FolderOpen className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {isZh ? '從 Google Drive 拉取 / 掛接現有 CV' : 'Pull or Link Existing Google Drive CV'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isZh
                    ? '貼上 Drive 檔案網址，或列出 Career OS 已存取的雲端履歷檔。'
                    : 'Paste a Drive file link or load CVs accessible in your Google Drive.'}
                </p>
              </div>
            </div>
            {googleConnection.connected && (
              <button
                type="button"
                disabled={loadingDriveFiles}
                onClick={handleLoadDriveFiles}
                className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {loadingDriveFiles ? (isZh ? '讀取中...' : 'Loading...') : isZh ? '掃描 Drive' : 'Scan Drive'}
              </button>
            )}
          </div>

          <form onSubmit={handleLinkSubmit} className="mt-4 space-y-2.5">
            <input
              type="text"
              value={driveLinkInput}
              onChange={(e) => setDriveLinkInput(e.target.value)}
              placeholder="https://drive.google.com/file/d/..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={driveLinkLabel}
                onChange={(e) => setDriveLinkLabel(e.target.value)}
                placeholder={isZh ? 'CV 顯示名稱（例：General CV 2026）' : 'CV label (e.g. General CV 2026)'}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!driveLinkInput.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{isZh ? '掛接 CV' : 'Link CV'}</span>
              </button>
            </div>
          </form>

          {driveListError && (
            <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {driveListError}
            </div>
          )}

          {driveFiles.length > 0 && (
            <div className="mt-3 max-h-36 space-y-1.5 overflow-y-auto border-t border-slate-100 pt-2.5">
              {driveFiles.map((file) => {
                const alreadyLinked = activeCvVersions.some((cv) => cv.driveFileId === file.id);
                return (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-slate-700">{file.name}</span>
                    {alreadyLinked ? (
                      <span className="shrink-0 text-[11px] font-medium text-emerald-700">
                        {isZh ? '已加入' : 'Added'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => importDriveCvFile(file)}
                        className="shrink-0 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700"
                      >
                        {isZh ? '+ 匯入' : '+ Import'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* CV Registry List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {isZh ? `我的 CV 版本庫 (${activeCvVersions.length})` : `My CV Versions (${activeCvVersions.length})`}
          </h2>
          <span className="text-xs text-slate-400">
            {isZh ? '可在「正式申請」直接選擇對應版本' : 'Selectable in Applications'}
          </span>
        </div>

        {activeCvVersions.length === 0 ? (
          <EmptyState
            title={isZh ? '尚未登錄任何 CV' : 'No CV versions yet'}
            description={
              isZh
                ? '使用上方表單上傳 PDF / DOCX 到 Google Drive，或貼上現有 Google Drive 連結。'
                : 'Upload a PDF / DOCX to Google Drive above, or link an existing Drive file.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeCvVersions.map((cv) => (
              <div
                key={cv.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-indigo-600">
                          {cv.id}
                        </span>
                        {cv.isPrimary && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <Star className="h-3 w-3" />
                            {isZh ? '主履歷' : 'Primary'}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                        {cv.label}
                      </h3>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{cv.fileName}</span>
                      </div>
                    </div>
                  </div>
                  {cv.targetFocus && (
                    <div className="mt-2 inline-block rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                      {cv.targetFocus}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                  <div className="flex items-center gap-2">
                    {cv.driveUrl && (
                      <a
                        href={cv.driveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                      >
                        <span>{isZh ? '在 Drive 開啟' : 'Open in Drive'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {!cv.isPrimary && (
                      <button
                        type="button"
                        onClick={() => updateCvVersion(cv.id, { isPrimary: true })}
                        className="text-xs text-slate-500 hover:text-amber-700"
                      >
                        {isZh ? '設為主履歷' : 'Set Primary'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteCvVersion(cv.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title={isZh ? '刪除' : 'Delete'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Career Profile & LinkedIn */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isZh ? '個人職涯檔案與 LinkedIn 預設搜尋' : 'Career Profile & LinkedIn Defaults'}
            </h2>
            <p className="text-xs text-slate-500">
              {isZh
                ? '「目標職位關鍵字」與「偏好地點」會自動帶入職位機會頁的 LinkedIn 即時爬蟲。'
                : 'Target roles and location automatically pre-fill the LinkedIn live job crawler.'}
            </p>
          </div>
          {profileSaved && (
            <span className="text-xs font-medium text-emerald-600">
              {isZh ? '已儲存' : 'Saved'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '目標職位關鍵字（供 LinkedIn 爬取）' : 'Target Job Keywords (for LinkedIn Crawler)'}
            </label>
            <input
              value={profile.targetRoles}
              onChange={(e) => setProfile({ ...profile, targetRoles: e.target.value })}
              placeholder="e.g. Technology Risk, Operational Resilience, TPRM"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '偏好地點' : 'Preferred Location'}
            </label>
            <input
              value={profile.preferredLocation}
              onChange={(e) => setProfile({ ...profile, preferredLocation: e.target.value })}
              placeholder="Hong Kong"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '個人 LinkedIn 網址' : 'LinkedIn Profile URL'}
            </label>
            <input
              type="url"
              value={profile.linkedinUrl}
              onChange={(e) => setProfile({ ...profile, linkedinUrl: e.target.value })}
              placeholder="https://www.linkedin.com/in/your-profile"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '專業定位 (Headline)' : 'Professional Headline'}
            </label>
            <input
              value={profile.headline}
              onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
              placeholder="e.g. VP Technology Risk & Operational Resilience"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          {profile.linkedinUrl ? (
            <a
              href={profile.linkedinUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              <span>{isZh ? '開啟我的 LinkedIn 檔案' : 'Open My LinkedIn Profile'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span />
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isZh ? '儲存職涯檔案' : 'Save Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
