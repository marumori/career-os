import React, { useState } from 'react';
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

const AppShell: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');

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
    </Layout>
  );
};

export const App: React.FC = () => (
  <WorkspaceProvider>
    <AppShell />
  </WorkspaceProvider>
);

export default App;
