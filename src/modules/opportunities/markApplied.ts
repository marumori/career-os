import { useWorkspace } from '../../hooks/useWorkspace';
import { Opportunity } from '../../types';
import { confirmSheet, toast } from '../../components/Feedback';
import { findApplicationDuplicate } from '../../lib/duplicates/duplicates';

/** "I applied": asks once, then links an existing application or creates one, and marks the job Applied. */
export function useMarkApplied(): (opp: Opportunity) => Promise<void> {
  const { data, activeApplications, createApplication, updateApplication, updateOpportunity } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';
  return async (opp: Opportunity) => {
    const ok = await confirmSheet({
      title: isZh ? '已在公司網站遞交申請？' : 'Applied on the company site?',
      body: isZh ? '我們會把它移到「申請追蹤」，並記錄今天為申請日期。' : 'We will move it to Applications and log today as the applied date.',
      confirmLabel: isZh ? '是，已申請' : 'Yes, I applied'
    });
    if (!ok) return;
    const existingApp = findApplicationDuplicate({ company: opp.company, jobTitle: opp.jobTitle, linkedOpportunityId: opp.id, requisitionId: opp.requisitionId }, activeApplications);
    if (existingApp) {
      // Already tracked (e.g. added by hand on the Applications page): link it instead of making a second one.
      updateOpportunity(opp.id, { status: 'Applied', linkedApplicationId: existingApp.record.id });
      if (!existingApp.record.linkedOpportunityId) updateApplication(existingApp.record.id, { linkedOpportunityId: opp.id }, false);
      toast(isZh ? `已連結到現有申請 ${existingApp.record.id}` : `Linked to your existing application ${existingApp.record.id}`);
      return;
    }
    const primaryCv = data.cvVersions.find((c) => !c.deletedAt && c.isPrimary);
    const inferredChannel =
      opp.jobSource === 'LinkedIn' || opp.jobSource === 'JobsDB'
        ? 'Job Board'
        : opp.jobSource === 'Recruiter Outreach'
          ? 'Recruiter Referral'
          : opp.jobSource === 'Referral'
            ? 'Internal Referral'
            : data.settings.applicationChannels[0] ?? 'Direct';
    const inferredMethod =
      opp.jobSource === 'LinkedIn'
        ? 'LinkedIn Easy Apply'
        : data.settings.applicationMethods[0] ?? 'Company Website';
    const createdApp = createApplication({
      linkedOpportunityId: opp.id,
      company: opp.company,
      jobTitle: opp.jobTitle,
      requisitionId: opp.requisitionId,
      status: data.settings.applicationStatuses[0] ?? 'Applied',
      appliedDate: new Date().toISOString().slice(0, 10),
      applicationChannel: inferredChannel,
      applicationMethod: inferredMethod,
      evidenceSource:
        opp.jobSource === 'LinkedIn' ? 'LinkedIn' : data.settings.evidenceSources[0] ?? 'Manual Input',
      cvVersionId: primaryCv?.id,
      notes: opp.notes
    });
    if (createdApp) {
      updateOpportunity(opp.id, { status: 'Applied', linkedApplicationId: createdApp.id });
    }
  };
}
