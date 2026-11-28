import React from 'react';
import { ModuleId } from '../../types';
import { useWorkspace } from '../../hooks/useWorkspace';
import { EmptyState, RefreshButton } from '../../components/StateViews';

const PHASE_MAP: Partial<Record<ModuleId, string>> = {
  interviews: 'Phase 5 — Multi-Round Interview Management (INT-)',
  contacts: 'Phase 5 — Recruiter & Network Contacts (CON-)',
  career: 'Phase 5 — Career Profile, Evidence (EVD-) & CV Registry (CV-)',
  insights: 'Phase 6 — Canonical Dashboard & Metric Definitions',
  evidence: 'Phase 7 — Evidence Inbox (EVI-) & Reconciliation Workflow'
};

export const ModulePlaceholder: React.FC<{ moduleId: ModuleId }> = ({ moduleId }) => {
  const { t } = useWorkspace();
  const phaseLabel = PHASE_MAP[moduleId] ?? t.common.phasePlanned;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.modules[moduleId]}</h1>
          <p className="text-sm text-slate-500">{phaseLabel}</p>
        </div>
        <RefreshButton />
      </div>
      <EmptyState title={t.modules[moduleId]} description={phaseLabel} />
    </div>
  );
};
