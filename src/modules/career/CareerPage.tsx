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
  ShieldAlert,
  Sparkles,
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
    updateCareerProfile,
    scanCvFileForAts,
    scanCvTextForAts,
    toggleAtsKeyword
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadFocus, setUploadFocus] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [atsWarning, setAtsWarning] = useState<string | null>(null);
  const [scanningAts, setScanningAts] = useState(false);

  const [cvPasteText, setCvPasteText] = useState(data.careerProfile.cvRawText || '');
  const [driveLinkInput, setDriveLinkInput] = useState('');
  const [driveLinkLabel, setDriveLinkLabel] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [driveListError, setDriveListError] = useState<string | null>(null);

  const [profile, setProfile] = useState(data.careerProfile);
  const [profileSaved, setProfileSaved] = useState(false);

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setAtsWarning(null);
    if (!file) return;
    if (!uploadLabel) {
      setUploadLabel(file.name.replace(/\.[^.]+$/, ''));
    }
    setScanningAts(true);
    try {
      const res = await scanCvFileForAts(file);
      if (res.text) setCvPasteText(res.text);
      if (res.warning) setAtsWarning(res.warning);
    } finally {
      setScanningAts(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    await uploadCvToDrive(
      selectedFile,
      uploadLabel || selectedFile.name.replace(/\.[^.]+$/, ''),
      uploadFocus
    );
    setSelectedFile(null);
    setUploadLabel('');
    setUploadFocus('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleScanPastedCv = () => {
    if (!cvPasteText.trim()) return;
    setAtsWarning(null);
    scanCvTextForAts(cvPasteText);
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
    updateCareerProfile({
      headline: profile.headline,
      preferredLocation: profile.preferredLocation,
      linkedinUrl: profile.linkedinUrl,
      patrolGates: profile.patrolGates
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  };

  const atsKeywords = data.careerProfile.atsKeywords ?? [];
  const selectedKeywords = atsKeywords.filter((k) => k.selected);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isZh ? '個人職涯、CV 與 ATS 20 關鍵詞' : 'My Career, CV & ATS 20 Keywords'}
          </h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '上傳 CV 後即時進行 Zero-Custody ATS 掃描，自動提取最多 20 個關鍵詞並連動 LinkedIn 爬蟲與 Fit 評分。'
              : 'Upload your CV to extract up to 20 ATS keywords locally and drive LinkedIn crawling & 0-100 ATS Fit scoring.'}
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
                {isZh ? '1. 上傳 CV（自動 ATS 掃描 20 關鍵詞）' : '1. Upload CV (Auto ATS 20-Keyword Scan)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '選擇 PDF / DOCX / TXT 即自動於瀏覽器本機提取 ATS 關鍵詞；連 Google 後可同步存進 Drive。'
                  : 'Selecting a PDF / DOCX / TXT immediately extracts ATS keywords locally and optionally uploads to Google Drive.'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              className="block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-600 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-indigo-700"
            />
            {scanningAts && (
              <div className="flex items-center gap-2 text-xs text-indigo-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{isZh ? '正在於本機掃描 CV 並提取 ATS 20 關鍵詞...' : 'Scanning CV locally for Top 20 ATS keywords...'}</span>
              </div>
            )}
            {atsWarning && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {atsWarning}
              </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                placeholder={isZh ? '版本名稱（例：Tech Risk v2）' : 'Version label (e.g. Tech Risk v2)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={uploadFocus}
                onChange={(e) => setUploadFocus(e.target.value)}
                placeholder={isZh ? '適用方向（選填，例：銀行 2LoD）' : 'Target focus (optional)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={!googleConnection.connected || !selectedFile || isSyncing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>
                {googleConnection.connected
                  ? isZh
                    ? '上傳檔案至 Google Drive 並登錄版本'
                    : 'Upload to Google Drive & Register CV'
                  : isZh
                    ? '連接 Google 後即可上傳檔案至 Drive'
                    : 'Connect Google to Upload to Drive'}
              </span>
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
                  {isZh ? '2. 從 Google Drive 拉取 / 掛接現有 CV' : '2. Pull or Link Existing Google Drive CV'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isZh
                    ? '貼上 Drive 檔案網址，或掃描 Career OS 已存取的雲端履歷檔。'
                    : 'Paste a Drive file link or scan CVs accessible in your Google Drive.'}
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

      {/* ATS Top 20 Keywords Panel */}
      <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isZh
                  ? `ATS 自動提取關鍵詞（${atsKeywords.length} / 20）`
                  : `ATS Extracted Keywords (${atsKeywords.length} / 20)`}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '僅從你的實際 CV 內容提取，絕不虛構技能。點擊標籤可勾選／取消作為 LinkedIn 爬蟲預設關鍵詞。'
                  : 'Extracted strictly from your CV text with zero fabrication. Click chips to toggle LinkedIn crawler keywords.'}
              </p>
            </div>
          </div>
          {atsKeywords.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('opportunities')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <span>
                {isZh
                  ? `用已選 ${selectedKeywords.length} 個詞去爬 LinkedIn →`
                  : `Crawl LinkedIn with ${selectedKeywords.length} Keywords →`}
              </span>
            </button>
          )}
        </div>

        {atsKeywords.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {atsKeywords.map((kw, index) => (
              <button
                key={kw.term}
                type="button"
                onClick={() => toggleAtsKeyword(kw.term)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  kw.selected
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span className="font-mono text-[10px] opacity-60">#{index + 1}</span>
                <span>{kw.term}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
            {isZh
              ? '尚未偵測到 ATS 關鍵詞：請於上方選擇 PDF/DOCX/TXT 履歷檔，或直接於下方貼上 CV 文字按「掃描 20 個關鍵詞」。'
              : 'No ATS keywords yet. Select a CV file above or paste your CV text below to extract your Top 20 ATS keywords.'}
          </div>
        )}

        <div className="mt-4 border-t border-slate-100 pt-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            {isZh ? 'CV 純文字檢視 / 貼上補充（若 PDF 為掃描圖片檔可貼於此）' : 'CV Text Preview / Manual Paste (for scanned PDFs)'}
          </label>
          <textarea
            rows={4}
            value={cvPasteText}
            onChange={(e) => setCvPasteText(e.target.value)}
            placeholder={
              isZh
                ? '貼上你的 CV 內容（支援中英文），再按「執行 ATS 20 關鍵詞掃描」...'
                : 'Paste your CV content here and click Run ATS 20-Keyword Scan...'
            }
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={!cvPasteText.trim()}
              onClick={handleScanPastedCv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isZh ? '執行 ATS 20 關鍵詞掃描' : 'Run ATS 20-Keyword Scan'}</span>
            </button>
          </div>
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

      {/* Patrol Gates & Exclusion Rules */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-start gap-2.5">
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {isZh ? '巡檢門檻、排除條件與 LinkedIn 檔案' : 'Patrol Gates, Exclusions & LinkedIn Profile'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? '逐職位套用薪酬／年假門檻及排除條件，不誤殺整類公司。'
                  : 'Applied per job during ATS Fit scoring and LinkedIn crawling without blanket company-type bans.'}
              </p>
            </div>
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
              {isZh ? '最低月薪門檻 (HK$)' : 'Salary Gate (Min Monthly HKD)'}
            </label>
            <input
              value={profile.patrolGates.minSalaryHkd}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, minSalaryHkd: e.target.value }
                })
              }
              placeholder="e.g. 65000"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '最低年假門檻 (天)' : 'Minimum Annual Leave (Days)'}
            </label>
            <input
              value={profile.patrolGates.minAnnualLeaveDays}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, minAnnualLeaveDays: e.target.value }
                })
              }
              placeholder="e.g. 20"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '排除職稱（逗號分隔）' : 'Excluded Job Titles (comma-separated)'}
            </label>
            <input
              value={profile.patrolGates.excludedTitles}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, excludedTitles: e.target.value }
                })
              }
              placeholder="e.g. Software Engineer, DevOps, Penetration Tester"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '排除公司（逗號分隔）' : 'Excluded Companies (comma-separated)'}
            </label>
            <input
              value={profile.patrolGates.excludedCompanies}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, excludedCompanies: e.target.value }
                })
              }
              placeholder="e.g. Company A, Company B"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isZh ? '排除其他條件（例如地點、輪班）' : 'Other Excluded Conditions (e.g. location, shift)'}
            </label>
            <input
              value={profile.patrolGates.excludedConditions}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, excludedConditions: e.target.value }
                })
              }
              placeholder="e.g. Night Shift, Shenzhen onsite"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={profile.patrolGates.permanentOnly}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, permanentOnly: e.target.checked }
                })
              }
              className="rounded border-slate-300"
            />
            <span>{isZh ? '只推薦永久職位 (Permanent Only)' : 'Permanent roles only'}</span>
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isZh ? '儲存門檻與檔案' : 'Save Gates & Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
