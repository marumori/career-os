import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';

/** Danger zone: wipe Career OS from this browser and the user's Google Drive. */
export const DeleteEverything: React.FC = () => {
  const { data, googleConnection, deleteEverything, isSyncing } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  const word = isZh ? '刪除' : 'DELETE';
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const hasGoogle = googleConnection.connected && Boolean(googleConnection.spreadsheetId || googleConnection.driveFolderId);

  return (
    <div className="rounded-lg border border-rose-200 p-3 text-xs" data-testid="delete-everything">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-rose-900">{isZh ? '刪除全部資料' : 'Delete all my data'}</div>
          <div className="text-slate-500">
            {hasGoogle
              ? isZh
                ? '呢個瀏覽器、你嘅 Career OS Sheet 同 Drive 備份會一次過刪走。'
                : 'Removes everything from this browser, your Career OS Sheet and Drive backups in one go.'
              : isZh
                ? '刪走呢個瀏覽器入面所有 Career OS 資料。'
                : 'Removes every Career OS record from this browser.'}
          </div>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isZh ? '刪除全部…' : 'Delete all…'}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-2 rounded-lg bg-rose-50/70 p-3">
          <ul className="list-disc space-y-1 pl-4 text-rose-900">
            <li>{isZh ? '所有職位、申請、面試、CV、設定、審計紀錄同 AI Key 會喺呢個瀏覽器刪除。' : 'Every job, application, interview, CV, setting, audit entry and AI key is removed from this browser.'}</li>
            {hasGoogle && (
              <li>
                {isZh
                  ? '你嘅 Career OS Sheet 同「Career OS Backups」「Career OS CVs」資料夾（連入面嘅檔案）會移去 Google Drive 垃圾桶，30 日後 Google 會永久刪除；想即刻刪除可以自己清空垃圾桶。你原本嘅 CV 檔案唔會受影響。'
                  : 'Your Career OS Sheet and the "Career OS Backups" and "Career OS CVs" folders (with what is inside) go to your Google Drive trash. Google deletes them for good after 30 days, or empty the trash yourself. Your original CV files are not touched.'}
              </li>
            )}
            <li>{isZh ? '巡檢會停止寫入，記得喺 Gemini 刪除排程動作。' : 'The patrol can no longer write anywhere. Remember to delete the scheduled action in Gemini.'}</li>
          </ul>
          <label className="block font-medium text-slate-700">
            {isZh ? `輸入「${word}」確認` : `Type ${word} to confirm`}
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className="mt-1 block w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={typed.trim().toUpperCase() !== word || isSyncing}
              onClick={() => void deleteEverything()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isSyncing ? (isZh ? '刪除緊…' : 'Deleting…') : isZh ? '永久刪除全部' : 'Delete everything'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTyped('');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
