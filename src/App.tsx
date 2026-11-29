import React, { useEffect, useState } from 'react';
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
import { isOnboarded, SetupWizard } from './modules/onboarding/SetupWizard';
import { useWorkspace } from './hooks/useWorkspace';

const AppShell: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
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
    window.addEventListener('career-os:open-setup', open);
    window.addEventListener('career-os:navigate', nav);
    return () => {
      window.removeEventListener('career-os:open-setup', open);
      window.removeEventListener('career-os:navigate', nav);
    };
  }, []);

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
        return <AiPage />;
      case 'evidence':
        return <EvidenceInboxPage />;
      case 'insights':
        return <InsightsPage />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'sync-audit':
        return <SyncAuditPage />;
      default:
        return <OverviewPage onNavigate={setActiveModule} />;
    }
  };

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
