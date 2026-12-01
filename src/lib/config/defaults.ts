import { WorkspaceSettings } from '../../types';

export const SCHEMA_VERSION = '1.0.0';

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  language: 'zh-HK',
  timezone: 'Asia/Hong_Kong',
  currency: 'HKD',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '24h',
  defaultSalaryPeriod: 'Monthly',
  applicationStatuses: [
    'Applied',
    'Viewed',
    'Screening',
    'Interviewing',
    'Offer',
    'Accepted',
    'Rejected',
    'Withdrawn',
    'On Hold'
  ],
  opportunityTypes: [
    'Permanent',
    'Contract',
    'Secondment',
    'Advisory / Fractional'
  ],
  actionTypes: [
    'Follow Up',
    'Prepare CV',
    'Submit Application',
    'Interview Prep',
    'Thank You Note',
    'Recruiter Reply',
    'Research Company'
  ],
  jobSources: [
    'LinkedIn',
    'JobsDB',
    'Company Website',
    'Recruiter Outreach',
    'Referral',
    'Other'
  ],
  applicationChannels: [
    'Direct',
    'Recruiter Referral',
    'Internal Referral',
    'Job Board'
  ],
  applicationMethods: [
    'Company Website',
    'Email',
    'LinkedIn Easy Apply',
    'Recruiter Portal',
    'WhatsApp'
  ],
  evidenceSources: [
    'Manual Input',
    'Email',
    'WhatsApp',
    'LinkedIn'
  ],
  followUpUrgencyDays: {
    warning: 7,
    urgent: 14
  },
  followUpRules: [
    { status: 'Applied', afterDays: 10 },
    { status: 'Viewed', afterDays: 7 },
    { status: 'Screening', afterDays: 7 },
    { status: 'Interviewing', afterDays: 5 }
  ],
  followUpWorkingDays: true,
  rollOverdueFollowUps: true,
  schemaVersion: SCHEMA_VERSION
};

export function formatDateBySetting(
  isoOrDate: string | undefined,
  format: 'DD/MM/YYYY' | 'YYYY-MM-DD'
): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return format === 'DD/MM/YYYY' ? `${dd}/${mm}/${yyyy}` : `${yyyy}-${mm}-${dd}`;
}

export function daysSince(isoOrDate: string): number {
  const then = new Date(isoOrDate).getTime();
  if (Number.isNaN(then)) return 0;
  const diff = Date.now() - then;
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}
