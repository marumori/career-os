import React, { useState } from 'react';
import {
  BarChart3,
  Bot,
  Briefcase,
  ClipboardList,
  CalendarClock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  Globe,
  History,
  Inbox,
  LayoutDashboard,
  MoreHorizontal,
  Plug,
  Settings,
  Users,
  X
} from 'lucide-react';
import { ModuleId } from '../types';
import { useWorkspace } from '../hooks/useWorkspace';
import { LocalWorkspaceBanner } from './LocalWorkspaceBanner';
import { ErrorBanner } from './StateViews';

interface LayoutProps {
  activeModule: ModuleId;
  onSelectModule: (module: ModuleId) => void;
  children: React.ReactNode;
}

const MODULE_ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  opportunities: Compass,
  applications: Briefcase,
  actions: CheckSquare,
  interviews: CalendarClock,
  contacts: Users,
  career: FileText,
  'cv-review': ClipboardList,
  ai: Bot,
  insights: BarChart3,
  evidence: Inbox,
  integrations: Plug,
  'sync-audit': History,
  settings: Settings
};

const MORE_MODULES: ModuleId[] = [
  'cv-review',
  'interviews',
  'actions',
  'career',
  'contacts',
  'insights',
  'ai',
  'integrations',
  'settings',
  'sync-audit'
];

export const Layout: React.FC<LayoutProps> = ({
  activeModule,
  onSelectModule,
  children
}) => {
  const { t, data, googleConnection, overdueActionsCount, setLanguage, errorMessage, refresh, activeEvidenceInbox } =
    useWorkspace();
  const updatesToReview = activeEvidenceInbox.filter((e) => ['Unreviewed', 'Matched', 'Conflict'].includes(e.status)).length;
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const navGroups: { label: string; items: ModuleId[] }[] = [
    { label: t.navSections.start, items: ['overview'] },
    { label: t.navSections.find, items: ['opportunities', 'cv-review'] },
    { label: t.navSections.track, items: ['applications', 'evidence', 'interviews', 'actions'] },
    { label: t.navSections.profile, items: ['career', 'contacts', 'insights'] },
    { label: t.navSections.setup, items: ['ai', 'integrations', 'settings', 'sync-audit'] }
  ];

  const toggleLanguage = () => {
    setLanguage(data.settings.language === 'zh-HK' ? 'en' : 'zh-HK');
  };

  const renderBadge = (id: ModuleId) => {
    if (id === 'evidence' && updatesToReview > 0) {
      return (
        <span className="ml-auto rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
          {updatesToReview}
        </span>
      );
    }
    if (id === 'actions' && overdueActionsCount > 0) {
      return (
        <span className="ml-auto rounded-full bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
          {overdueActionsCount}
        </span>
      );
    }
    return null;
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`hidden border-r border-slate-200 bg-white transition-all duration-200 md:flex md:flex-col ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3">
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-slate-900">
                {t.appName}
              </div>
              <div className="truncate text-[11px] text-slate-500">{t.tagline}</div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle Sidebar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {navGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((id) => {
                  const Icon = MODULE_ICONS[id];
                  const isActive = activeModule === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectModule(id)}
                      title={t.modules[id]}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{t.modules[id]}</span>}
                      {!collapsed && renderBadge(id)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3">
          {!collapsed ? (
            <div className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
              <div className="font-semibold text-slate-800">{t.workspaceStatus.title}</div>
              <div className="flex items-center justify-between">
                <span>Mode</span>
                <span
                  className={`font-medium ${
                    googleConnection.connected ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {googleConnection.connected ? 'Local + Google' : 'Local'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{t.workspaceStatus.googleSheets}</span>
                <span
                  className={
                    googleConnection.sheetsConnected
                      ? 'font-medium text-emerald-700'
                      : 'text-slate-400'
                  }
                >
                  {googleConnection.sheetsConnected
                    ? data.settings.language === 'zh-HK'
                      ? '已連接'
                      : 'Connected'
                    : t.workspaceStatus.notConnected}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{t.workspaceStatus.googleDrive}</span>
                <span
                  className={
                    googleConnection.driveConnected
                      ? 'font-medium text-emerald-700'
                      : 'text-slate-400'
                  }
                >
                  {googleConnection.driveConnected
                    ? data.settings.language === 'zh-HK'
                      ? '已連接'
                      : 'Connected'
                    : t.workspaceStatus.notConnected}
                </span>
              </div>
              <div className="pt-1 text-[10px] text-slate-400">
                {t.workspaceStatus.lastRefresh}: {new Date(data.lastLoadedAt).toLocaleTimeString()}
              </div>
            </div>
          ) : (
            <div className="flex justify-center">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  googleConnection.connected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                title={t.workspaceStatus.localMode}
              />
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900 md:hidden">{t.appName}</span>
            <span className="hidden text-sm font-semibold text-slate-800 md:inline">
              {t.modules[activeModule]}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5 text-slate-500" />
              <span>{data.settings.language === 'zh-HK' ? '繁體中文' : 'EN'}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <LocalWorkspaceBanner />
          {errorMessage && <ErrorBanner message={errorMessage} onRetry={refresh} />}
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {(
          [
            { id: 'overview', label: t.modules.overview },
            { id: 'opportunities', label: t.modules.opportunities },
            { id: 'applications', label: t.modules.applications },
            { id: 'evidence', label: t.modules.evidence }
          ] as { id: ModuleId; label: string }[]
        ).map((item) => {
          const Icon = MODULE_ICONS[item.id];
          const isActive = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onSelectModule(item.id);
              }}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
                isActive ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.label}</span>
              {item.id === 'evidence' && updatesToReview > 0 && (
                <span className="absolute right-[calc(50%-18px)] top-0.5 min-w-[16px] rounded-full bg-indigo-600 px-1 text-[10px] font-bold leading-4 text-white">
                  {updatesToReview}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
            moreOpen || MORE_MODULES.includes(activeModule) ? 'text-indigo-600' : 'text-slate-500'
          }`}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>{t.mobileMore}</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-slate-900/40 md:hidden">
          <div className="rounded-t-2xl bg-white p-4 pb-8 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">{t.mobileMore}</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MORE_MODULES.map((id) => {
                const Icon = MODULE_ICONS[id];
                const isActive = activeModule === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onSelectModule(id);
                      setMoreOpen(false);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-left text-sm font-medium ${
                      isActive
                        ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t.modules[id]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
