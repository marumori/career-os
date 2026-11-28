import React, { useState } from 'react';
import { ModuleId } from './types';
import { WorkspaceProvider } from './hooks/useWorkspace';
import { Layout } from './components/Layout';
import { OverviewPage } from './modules/overview/OverviewPage';
import { OpportunitiesPage } from './modules/opportunities/OpportunitiesPage';
import { ApplicationsPage } from './modules/applications/ApplicationsPage';
import { ActionsPage } from './modules/actions/ActionsPage';
import { CareerPage } from './modules/career/CareerPage';
import { SettingsPage } from './modules/settings/SettingsPage';
import { SyncAuditPage } from './modules/audit/SyncAuditPage';
import { IntegrationsPage } from './modules/integrations/IntegrationsPage';
import { ModulePlaceholder } from './modules/placeholder/ModulePlaceholder';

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
      case 'career':
        return <CareerPage onNavigate={setActiveModule} />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'sync-audit':
        return <SyncAuditPage />;
      default:
        return <ModulePlaceholder moduleId={activeModule} />;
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
