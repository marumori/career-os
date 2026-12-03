import React, { useCallback, useEffect, useState } from 'react';
import { ModuleId } from './types';
import { WorkspaceProvider } from './hooks/useWorkspace';
import { Layout } from './components/Layout';
import { OverviewPage } from './modules/overview/OverviewPage';
import { OpportunitiesPage } from './modules/opportunities/OpportunitiesPage';
import { ApplicationsPage } from './modules/applications/ApplicationsPage';
import { ActionsPage } from './modules/actions/ActionsPage';
import { InterviewsPage } from './modules/interviews/InterviewsPage';
import { ContactsPage } from './modules/contacts/ContactsPage';
import { CareerPage } from './modules/career/CareerPage';
import { EvidenceInboxPage } from './modules/evidence/EvidenceInboxPage';
import { InsightsPage } from './modules/insights/InsightsPage';
import { SettingsPage } from './modules/settings/SettingsPage';
import { SyncAuditPage } from './modules/audit/SyncAuditPage';
import { IntegrationsPage } from './modules/integrations/IntegrationsPage';
import { CvReviewPage } from './modules/cvreview/CvReviewPage';
import { AiPage } from './modules/ai/AiPage';
import { SettingsTabs } from './components/SettingsTabs';
import { isOnboarded, SetupWizard } from './modules/onboarding/SetupWizard';
import { useWorkspace } from './hooks/useWorkspace';
import { LockScreen } from './components/LockScreen';
import { isLocked } from './lib/security/appLock';
import { readWorkspaceOwner } from './lib/storage/workspaceOwner';

const MODULES: ModuleId[] = [
  'overview', 'opportunities', 'applications', 'actions', 'interviews', 'contacts', 'career',
  'cv-review', 'ai', 'insights', 'evidence', 'integrations', 'sync-audit', 'settings'
];

function readRoute(): ModuleId | null {
  const m = /^#\/([a-z-]+)$/.exec(window.location.hash)?.[1] as ModuleId | undefined;
  return m && MODULES.includes(m) ? m : null;
}

const AppShell: React.FC = () => {
  // The current page lives in the URL (#/cv-review), so when iOS reloads the tab
  // after the user switches to ChatGPT and back, they land where they were.
  const [activeModule, setActiveModuleState] = useState<ModuleId>(() => readRoute() ?? 'overview');
  const setActiveModule = useCallback((m: ModuleId) => {
    setActiveModuleState(m);
    try {
      if (window.location.hash !== `#/${m}`) window.history.replaceState(null, '', m === 'overview' ? '/' : `#/${m}`);
    } catch {
      /* ignore */
    }
  }, []);
  const { data, refreshState } = useWorkspace();
  const [showSetup, setShowSetup] = useState(false);

  // First visit: open the setup wizard, unless this browser already has a workspace.
  useEffect(() => {
    if (refreshState !== 'success' || isOnboarded()) return;
    const hasData = data.cvVersions.length > 0 || data.opportunities.length > 0 || data.applications.length > 0;
    if (!hasData) setShowSetup(true);
  }, [refreshState, data.cvVersions.length, data.opportunities.length, data.applications.length]);

  useEffect(() => {
    const open = () => setShowSetup(true);
    const nav = (e: Event) => {
      const id = (e as CustomEvent<ModuleId>).detail;
      if (id) {
        setActiveModule(id);
        window.scrollTo({ top: 0 });
      }
    };
    const onHash = () => {
      const r = readRoute();
      if (r) setActiveModuleState(r);
    };
    window.addEventListener('career-os:open-setup', open);
    window.addEventListener('career-os:navigate', nav);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('career-os:open-setup', open);
      window.removeEventListener('career-os:navigate', nav);
      window.removeEventListener('hashchange', onHash);
    };
  }, [setActiveModule]);

  // App lock: re-evaluated when the lock setting changes or this tab signs in.
  const [, setLockTick] = useState(0);
  useEffect(() => {
    const bump = () => setLockTick((n) => n + 1);
    window.addEventListener('career-os:app-lock', bump);
    return () => window.removeEventListener('career-os:app-lock', bump);
  }, []);
  const owner = readWorkspaceOwner();

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewPage onNavigate={setActiveModule} />;
      case 'opportunities':
        return <OpportunitiesPage />;
      case 'applications':
        return <ApplicationsPage />;
      case 'actions':
        return <ActionsPage />;
      case 'interviews':
        return <InterviewsPage />;
      case 'contacts':
        return <ContactsPage />;
      case 'career':
        return <CareerPage onNavigate={setActiveModule} />;
      case 'cv-review':
        return <CvReviewPage onNavigate={setActiveModule} />;
      case 'ai':
        return <AiPage onNavigate={setActiveModule} />;
      case 'evidence':
        return <EvidenceInboxPage />;
      case 'insights':
        return <InsightsPage />;
      case 'integrations':
      case 'settings':
      case 'sync-audit':
        return (
          <>
            <SettingsTabs active={activeModule} onSelect={setActiveModule} />
            {activeModule === 'integrations' ? <IntegrationsPage /> : activeModule === 'sync-audit' ? <SyncAuditPage /> : <SettingsPage />}
          </>
        );
      default:
        return <OverviewPage onNavigate={setActiveModule} />;
    }
  };

  if (owner && isLocked(owner)) return <LockScreen owner={owner} />;

  return (
    <Layout activeModule={activeModule} onSelectModule={setActiveModule}>
      {renderModule()}
      {showSetup && <SetupWizard onClose={() => setShowSetup(false)} onNavigate={setActiveModule} />}
    </Layout>
  );
};

export const App: React.FC = () => (
  <WorkspaceProvider>
    <AppShell />
  </WorkspaceProvider>
);

export default App;
