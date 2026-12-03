import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  Plug,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Upload,
  FileUp,
} from 'lucide-react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { DriveFileSummary } from '../../lib/google/driveSync';
import { EmptyState } from '../../components/StateViews';
import { AI_TAB_KEY } from '../ai/AiPage';
import { addRoles, removeRoles, splitRoles, suggestJobTitles, toggleRole } from '../../lib/ats/suggestTitles';

export const CareerPage: React.FC<{ onNavigate: (m: ModuleId) => void }> = ({ onNavigate }) => {
  const {
    data,
    activeCvVersions,
    primaryCv,
    activeAtsKeywords,
    googleConnection,
    isSyncing,
    syncNotice,
    clearSyncNotice,
    addCvFromFile,
    linkDriveCv,
    importDriveCvFile,
    listDriveCvs,
    updateCvVersion,
    deleteCvVersion,
    updateCareerProfile,
    rescanCvFromDrive,
    toggleAtsKeyword,
    setAllAtsKeywords
  } = useWorkspace();

  const isZh = data.settings.language === 'zh-HK';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoScannedRef = useRef<Set<string>>(new Set());

  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadFocus, setUploadFocus] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [atsWarning, setAtsWarning] = useState<string | null>(null);
  const [rescanningCvId, setRescanningCvId] = useState<string | null>(null);

  const [driveLinkInput, setDriveLinkInput] = useState('');
  const [driveLinkLabel, setDriveLinkLabel] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [driveListError, setDriveListError] = useState<string | null>(null);

  const [profile, setProfile] = useState(data.careerProfile);
  const [profileSaved, setProfileSaved] = useState(false);

  // Automatically scan Default / Primary CV from Google Drive if uploaded earlier without ATS keywords
  useEffect(() => {
    if (
      primaryCv &&
      primaryCv.driveFileId &&
      googleConnection.connected &&
      (!primaryCv.atsKeywords || primaryCv.atsKeywords.length === 0) &&
      !autoScannedRef.current.has(primaryCv.id)
    ) {
      autoScannedRef.current.add(primaryCv.id);
      setRescanningCvId(primaryCv.id);
      setAtsWarning(null);
      rescanCvFromDrive(primaryCv.id)
        .then((res) => {
          if (res.warning) setAtsWarning(res.warning);
        })
        .finally(() => setRescanningCvId(null));
    }
  }, [primaryCv, googleConnection.connected, rescanCvFromDrive]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setAtsWarning(null);
    const res = await addCvFromFile(selectedFile, {
      label: uploadLabel || selectedFile.name.replace(/\.[^.]+$/, ''),
      targetFocus: uploadFocus
    });
    if (res.warning) setAtsWarning(res.warning);
    setSelectedFile(null);
    setUploadLabel('');
    setUploadFocus('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRescanCv = async (cvId: string) => {
    setRescanningCvId(cvId);
    setAtsWarning(null);
    try {
      const res = await rescanCvFromDrive(cvId);
      if (res.warning) setAtsWarning(res.warning);
    } finally {
      setRescanningCvId(null);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveLinkInput.trim()) return;
    await linkDriveCv(driveLinkInput.trim(), driveLinkLabel.trim() || 'Google Drive CV');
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

  const selectedKeywords = activeAtsKeywords.filter((k) => k.selected);
  const suggestedTitles = suggestJobTitles(activeAtsKeywords, 10);
  const targetRoleSet = new Set(splitRoles(data.careerProfile.targetRoles).map((r) => r.toLowerCase()));
  const pickedCount = suggestedTitles.filter((t) => targetRoleSet.has(t.title.toLowerCase())).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isZh ? '個人職涯與 CV 管理' : 'My Career & CV Registry'}
          </h1>
          <p className="text-sm text-slate-500">
            {isZh
              ? '預設展示主履歷 (Default CV) 自動識別的 20 個 ATS 關鍵詞，所有上傳或匯入的 CV 均自動完成 ATS 分析。'
              : 'Displays Top 20 ATS keywords extracted directly from your Default CV. Every uploaded or Drive-imported CV is scanned automatically.'}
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


      {/* Default CV ATS Top 20 Keywords Hero Panel */}
      <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  {isZh
                    ? `主履歷 ATS 識別關鍵詞（${activeAtsKeywords.length} / 20）`
                    : `Default CV ATS Keywords (${activeAtsKeywords.length} / 20)`}
                </h2>
                {primaryCv && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    <Star className="h-3 w-3" />
                    {primaryCv.id} · {primaryCv.label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {isZh
                  ? '直接從主履歷檔案自動識別（無需人手輸入）。切換下方主履歷會自動切換對應的 ATS 關鍵詞；點擊標籤可微調 LinkedIn 爬蟲預設詞。'
                  : 'Automatically extracted from your Default CV (no manual entry). Switching Default CV updates these keywords automatically.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {primaryCv && (primaryCv.markdown || (primaryCv.driveFileId && googleConnection.connected)) && (
              <button
                type="button"
                disabled={rescanningCvId === primaryCv.id}
                onClick={() => handleRescanCv(primaryCv.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${rescanningCvId === primaryCv.id ? 'animate-spin' : ''}`}
                />
                <span>{isZh ? '重新識別' : 'Rescan'}</span>
              </button>
            )}
            {activeAtsKeywords.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('opportunities')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <span>
                  {isZh
                    ? `用已選 ${selectedKeywords.length} 詞去爬 LinkedIn →`
                    : `Crawl LinkedIn (${selectedKeywords.length}) →`}
                </span>
              </button>
            )}
          </div>
        </div>

        {rescanningCvId && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>
              {isZh
                ? '正在從 Google Drive 讀取主履歷並自動識別 20 個 ATS 關鍵詞...'
                : 'Reading Default CV from Google Drive and extracting Top 20 ATS keywords...'}
            </span>
          </div>
        )}

        {atsWarning && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {atsWarning}
          </div>
        )}

        {!rescanningCvId && activeAtsKeywords.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {isZh
                ? `已選 ${selectedKeywords.length} / ${activeAtsKeywords.length}，撳個別關鍵詞可以加減`
                : `${selectedKeywords.length} of ${activeAtsKeywords.length} selected. Tap a keyword to switch it on or off`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={selectedKeywords.length === activeAtsKeywords.length}
                onClick={() => setAllAtsKeywords(true)}
                className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isZh ? '全選' : 'Select all'}
              </button>
              <button
                type="button"
                disabled={selectedKeywords.length === 0}
                onClick={() => setAllAtsKeywords(false)}
                className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isZh ? '全部取消' : 'Clear all'}
              </button>
            </div>
          </div>
        )}
        {!rescanningCvId && activeAtsKeywords.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {activeAtsKeywords.map((kw, index) => (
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
        )}

        {!rescanningCvId && activeAtsKeywords.length > 0 && suggestedTitles.length === 0 && (
          <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
            {isZh
              ? '揀返至少一個 ATS 關鍵詞，呢度就會顯示建議職位名稱。'
              : 'Select at least one ATS keyword above to see suggested job titles here.'}
          </p>
        )}

        {!rescanningCvId && suggestedTitles.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Briefcase className="h-4 w-4 text-indigo-600" />
                  {isZh ? `建議職位名稱（已選 ${pickedCount} / ${suggestedTitles.length}）` : `Suggested job titles (${pickedCount} / ${suggestedTitles.length} picked)`}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isZh
                    ? '由上面已選嘅 ATS 關鍵詞配對出嚟。撳一下加入或移除「目標職位」；目標職位會直接用作每日巡檢同 LinkedIn 嘅搜尋字。'
                    : 'Matched from the ATS keywords selected above. Tap to add or remove a target role; target roles are what the daily patrol and LinkedIn search for.'}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={pickedCount === suggestedTitles.length}
                  onClick={() => updateCareerProfile({ targetRoles: addRoles(data.careerProfile.targetRoles, suggestedTitles.map((t) => t.title)) })}
                  className="min-h-[36px] rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isZh ? '全部加入' : 'Add all'}
                </button>
                <button
                  type="button"
                  disabled={pickedCount === 0}
                  onClick={() => updateCareerProfile({ targetRoles: removeRoles(data.careerProfile.targetRoles, suggestedTitles.map((t) => t.title)) })}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isZh ? '全部取消' : 'Clear all'}
                </button>
              </div>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {suggestedTitles.map((t, i) => {
                const on = targetRoleSet.has(t.title.toLowerCase());
                return (
                  <li key={t.title}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateCareerProfile({ targetRoles: toggleRole(data.careerProfile.targetRoles, t.title) })}
                      className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left transition ${
                        on ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>
                        {on && <Check className="h-3 w-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900">
                          <span className="mr-1 font-mono text-[10px] text-slate-400">#{i + 1}</span>
                          {t.title}
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          {isZh ? '關聯關鍵詞：' : 'From: '}
                          {t.keywords.slice(0, 4).join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {isZh ? '而家嘅目標職位：' : 'Current target roles: '}
                <span className="text-slate-700">{data.careerProfile.targetRoles || (isZh ? '（未設定）' : '(none)')}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem(AI_TAB_KEY, 'search');
                  } catch {
                    /* ignore */
                  }
                  onNavigate('ai');
                }}
                className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
              >
                {isZh ? '去「② 搵職位範圍」睇實際搜尋 →' : 'See what the patrol searches →'}
              </button>
            </div>
          </div>
        )}

        {!rescanningCvId && activeAtsKeywords.length === 0 && (
          <div className="mt-4 rounded-lg bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
            {primaryCv
              ? isZh
                ? '此主履歷尚未完成 ATS 識別（若為圖片掃描 PDF，建議改上傳文字版 PDF 或 DOCX），可點擊上方「重新識別」。'
                : 'No readable text extracted from this Default CV yet. Upload a text-based PDF/DOCX or click Rescan.'
              : isZh
                ? '請在下方上傳你的第一份 CV（PDF / DOCX）或從 Google Drive 匯入，系統會自動設為主履歷並提取 20 個 ATS 關鍵詞。'
                : 'Upload your first CV (PDF / DOCX) or import from Google Drive below to automatically extract your Top 20 ATS keywords.'}
          </div>
        )}
      </div>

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
                {isZh ? '上傳 CV' : 'Upload your CV'}
              </h2>
              <p className="text-xs text-slate-500">
                {isZh
                  ? 'CV 只在你的裝置內讀取（已連接 Google 時亦存一份到你的 Drive），並自動找出 20 個關鍵字。不會上傳到我們的伺服器。'
                  : 'Converted to Markdown (.md) in your browser, saved on this device (and your Drive if connected), then scanned for the Top 20 ATS keywords. The file never goes to this site\'s server.'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-4 py-3 text-sm font-semibold text-indigo-700 active:bg-indigo-100">
              <FileUp className="h-5 w-5" />
              <span className="truncate">{selectedFile ? selectedFile.name : isZh ? '選擇 CV 檔案（PDF / Word）' : 'Choose your CV (PDF / Word)'}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.md,.markdown,.txt"
                disabled={isSyncing}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  if (f && !uploadLabel) setUploadLabel(f.name.replace(/\.[^.]+$/, ''));
                }}
                className="sr-only"
              />
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                disabled={isSyncing}
                placeholder={isZh ? '版本名稱（例：FP&A 版）' : 'Version name (e.g. FP&A version)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-100"
              />
              <input
                type="text"
                value={uploadFocus}
                onChange={(e) => setUploadFocus(e.target.value)}
                disabled={isSyncing}
                placeholder={isZh ? '適用方向（選填，例：金融科技公司）' : 'Target focus (optional)'}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={!selectedFile || isSyncing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>{isZh ? '轉成 .md 保存並識別 ATS' : 'Save as .md & Extract ATS'}</span>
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
                  {isZh ? '從 Google Drive 匯入現有 CV' : 'Import Existing CV from Google Drive'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isZh
                    ? '掃描 Drive 檔案一鍵匯入並自動進行 ATS 分析，或貼上 Drive 連結。'
                    : 'Scan your Google Drive to import & auto-scan CVs, or paste a Drive link.'}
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
                disabled={!driveLinkInput.trim() || isSyncing}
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
                        disabled={isSyncing}
                        onClick={() => importDriveCvFile(file)}
                        className="shrink-0 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700"
                      >
                        {isZh ? '+ 匯入並掃描' : '+ Import & Scan'}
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
            {isZh ? '每份 CV 獨立保存 ATS 關鍵詞，主履歷會自動套用至全站' : 'Each CV stores its own ATS keywords; Default CV drives LinkedIn search'}
          </span>
        </div>

        {activeCvVersions.length === 0 ? (
          <EmptyState
            title={isZh ? '尚未登錄任何 CV' : 'No CV versions yet'}
            description={
              isZh
                ? '使用上方表單上傳 PDF / DOCX 到 Google Drive，或從 Drive 匯入。'
                : 'Upload a PDF / DOCX to Google Drive above, or import from Drive.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeCvVersions.map((cv) => {
              const kwCount = cv.atsKeywords?.length ?? cv.extractedKeywords?.length ?? 0;
              return (
                <div
                  key={cv.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    cv.isPrimary
                      ? 'border-indigo-300 bg-indigo-50/30'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-indigo-600">
                        {cv.id}
                      </span>
                      {cv.isPrimary && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          <Star className="h-3 w-3" />
                          {isZh ? '主履歷 (Default)' : 'Default CV'}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          kwCount > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {kwCount > 0
                          ? isZh
                            ? `ATS ${kwCount} 詞`
                            : `ATS ${kwCount} keywords`
                          : isZh
                            ? '待掃描 ATS'
                            : 'Pending ATS'}
                      </span>
                    </div>
                    <h3 className="mt-1 truncate text-sm font-semibold text-slate-900">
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

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      {cv.driveUrl && (
                        <a
                          href={cv.driveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                        >
                          <span>{isZh ? '開啟 Drive' : 'Drive'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {(cv.markdown || (cv.driveFileId && googleConnection.connected)) && (
                        <button
                          type="button"
                          disabled={rescanningCvId === cv.id}
                          onClick={() => handleRescanCv(cv.id)}
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-indigo-700"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${rescanningCvId === cv.id ? 'animate-spin' : ''}`}
                          />
                          <span>{isZh ? '掃描 ATS' : 'Scan ATS'}</span>
                        </button>
                      )}
                      {!cv.isPrimary && (
                        <button
                          type="button"
                          onClick={() => updateCvVersion(cv.id, { isPrimary: true })}
                          className="text-xs font-medium text-amber-700 hover:underline"
                        >
                          {isZh ? '設為主履歷' : 'Set Default'}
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
              );
            })}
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
                  : 'Applied per job during ATS Fit scoring without blanket company-type bans.'}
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
              placeholder={isZh ? '例如：香港、新加坡、倫敦' : 'e.g. Singapore, London, Remote'}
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
              {isZh ? `最低薪酬門檻 (${data.settings.currency})` : `Salary gate (min pay, ${data.settings.currency})`}
            </label>
            <div className="flex gap-2">
            <select
              value={profile.patrolGates.salaryPeriod ?? 'monthly'}
              onChange={(e) =>
                setProfile({ ...profile, patrolGates: { ...profile.patrolGates, salaryPeriod: e.target.value as 'monthly' | 'annual' } })
              }
              aria-label={isZh ? '薪酬以月或年計' : 'Pay per month or per year'}
              className="rounded-lg border border-slate-200 px-2 py-2 text-xs"
            >
              <option value="monthly">{isZh ? '月薪' : 'Monthly'}</option>
              <option value="annual">{isZh ? '年薪' : 'Annual'}</option>
            </select>
            <input
              value={profile.patrolGates.minSalaryHkd}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, minSalaryHkd: e.target.value }
                })
              }
              placeholder={isZh ? '例如 50000' : 'e.g. 50000'}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            </div>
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
          <div className="sm:col-span-2 rounded-lg border border-dashed border-slate-200 p-3">
            <p className="mb-2 text-xs font-medium text-slate-700">
              {isZh ? '其他可接受的薪酬／年假組合（符合任何一個即可）' : 'Other pay / leave combinations you accept (any one is enough)'}
            </p>
            {(profile.patrolGates.extraSalaryTiers ?? []).map((tier, i) => {
              const setTier = (patch: Partial<typeof tier>) => {
                const tiers = [...(profile.patrolGates.extraSalaryTiers ?? [])];
                tiers[i] = { ...tier, ...patch };
                setProfile({ ...profile, patrolGates: { ...profile.patrolGates, extraSalaryTiers: tiers } });
              };
              return (
                <div key={i} className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">{isZh ? (profile.patrolGates.salaryPeriod === 'annual' ? '或 年薪 ≥' : '或 月薪 ≥') : 'or pay ≥'}</span>
                  <input
                    value={tier.minMonthly}
                    onChange={(e) => setTier({ minMonthly: e.target.value })}
                    placeholder="55000"
                    aria-label={isZh ? '最低薪酬' : 'Minimum pay'}
                    className="w-24 rounded-lg border border-slate-200 px-2 py-1.5"
                  />
                  <span className="text-slate-500">{isZh ? '年假 ≥' : 'leave ≥'}</span>
                  <input
                    value={tier.minLeaveDays}
                    onChange={(e) => setTier({ minLeaveDays: e.target.value })}
                    placeholder="15"
                    aria-label={isZh ? '最少年假日數' : 'Minimum leave days'}
                    className="w-16 rounded-lg border border-slate-200 px-2 py-1.5"
                  />
                  <span className="text-slate-500">{isZh ? '日' : 'days'}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({
                        ...profile,
                        patrolGates: { ...profile.patrolGates, extraSalaryTiers: (profile.patrolGates.extraSalaryTiers ?? []).filter((_, j) => j !== i) }
                      })
                    }
                    title={isZh ? '刪除' : 'Remove'}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() =>
                setProfile({
                  ...profile,
                  patrolGates: { ...profile.patrolGates, extraSalaryTiers: [...(profile.patrolGates.extraSalaryTiers ?? []), { minMonthly: '', minLeaveDays: '' }] }
                })
              }
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              {isZh ? '+ 加一個組合' : '+ Add a combination'}
            </button>
            <p className="mt-2 text-[11px] text-slate-500">
              {isZh
                ? '例如「月薪 60K 配 20 日年假，或 62K 配 15 日年假」。職位未寫明薪酬或年假時會標示為「未知」，不會當作符合。'
                : 'e.g. "60K with 20 days\' leave, or 62K with 15 days". A job that does not state pay or leave is marked unknown, never a pass.'}
            </p>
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
