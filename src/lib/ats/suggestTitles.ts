import { AtsKeyword } from '../../types';
import { canonicalAtsTerm } from './atsEngine';

/**
 * Job titles that fit a set of ATS keywords. Each curated ATS term (see atsEngine)
 * maps to the titles recruiters actually post for that skill. Titles are scored by
 * the keywords behind them, so a title backed by several strong CV keywords ranks first.
 * Runs in the browser with no AI key, so it works for every user.
 */
const TITLES_BY_TERM: Record<string, string[]> = {
  'Technology Risk': ['Technology Risk Manager', 'IT Risk Manager', 'Technology Risk Management Lead'],
  'Operational Resilience': ['Operational Resilience Manager', 'Resilience Risk Manager'],
  'Third-Party Risk Management': ['Third Party Risk Manager', 'Vendor Risk Manager', 'Outsourcing Risk Manager'],
  'Business Continuity': ['Business Continuity Manager', 'BCM Manager', 'Operational Resilience Manager'],
  GRC: ['GRC Manager', 'Enterprise Risk Manager'],
  'Cyber Risk': ['Cyber Risk Manager', 'Information Security Risk Manager', 'Information Security Manager'],
  'Second Line of Defense': ['Technology Risk Manager', 'Operational Risk Manager'],
  'Internal Controls': ['Risk and Control Manager', 'Operational Risk Manager', 'Controls Assurance Manager'],
  'Incident Management': ['Incident Manager', 'Crisis Management Lead'],
  'IT Audit': ['IT Audit Manager', 'Technology Audit Manager'],
  'Cloud Governance': ['Cloud Risk Manager', 'Cloud Security Governance Lead'],
  'Data Governance': ['Data Governance Manager', 'Data Privacy Manager', 'Data Protection Officer'],
  'AI Governance': ['AI Risk Manager', 'AI Governance Lead', 'Model Risk Manager'],
  'Product Management': ['Product Manager', 'Senior Product Manager'],
  'Project Management': ['Project Manager', 'Programme Manager'],
  'HKMA OR-2': ['Technology Risk Manager', 'Operational Resilience Manager', 'Regulatory Compliance Manager'],
  'C-RAF': ['Cyber Risk Manager', 'Cyber Resilience Manager'],
  'SFC Compliance': ['Regulatory Compliance Manager', 'Technology Compliance Manager'],
  'ISO 27001': ['Information Security Manager', 'ISMS Manager', 'Information Security Governance Manager'],
  'ISO 22301': ['Business Continuity Manager'],
  'NIST CSF': ['Cyber Security Governance Manager', 'Information Security Manager'],
  'SOC 2': ['Security Compliance Manager', 'IT Audit Manager'],
  CRISC: ['IT Risk Manager', 'IT Audit Manager'],
  'ServiceNow GRC': ['GRC Manager', 'Risk Systems Manager'],
  'KRI / KPI Reporting': ['Risk Reporting Manager', 'Operational Risk Manager'],
  'Policy & Standards': ['Risk Governance Manager', 'Policy and Governance Manager'],
  'Vendor Due Diligence': ['Vendor Risk Manager', 'Third Party Risk Manager'],
  'Scenario Testing': ['Operational Resilience Manager', 'Business Continuity Manager'],
  'Data Analysis': ['Data Analyst', 'Business Analyst'],
  SQL: ['Data Analyst'],
  Python: ['Data Analyst', 'Automation Engineer'],
  Tableau: ['BI Analyst'],
  Salesforce: ['CRM Manager'],
  SAP: ['ERP Consultant'],
  'Agile / Scrum': ['Scrum Master', 'Agile Project Manager'],
  'Budget Management': ['Finance Manager'],
  'Process Improvement': ['Process Improvement Manager', 'Business Transformation Manager'],
  'Digital Marketing': ['Digital Marketing Manager'],
  'Business Development': ['Business Development Manager', 'Account Manager'],
  'Customer Experience': ['Customer Experience Manager', 'Client Service Manager'],
  'Supply Chain': ['Supply Chain Manager', 'Procurement Manager'],
  'Human Resources': ['HR Business Partner', 'Talent Acquisition Manager'],
  Accounting: ['Accountant', 'Financial Reporting Manager'],
  'Software Development': ['Software Engineer', 'Full Stack Developer'],
  'Cloud Platforms': ['Cloud Engineer', 'DevOps Engineer'],
  'Generative AI': ['AI Product Manager', 'Machine Learning Engineer']
};

export interface SuggestedTitle {
  title: string;
  /** The ATS keywords (as shown to the user) that point to this title, strongest first. */
  keywords: string[];
  score: number;
}

export function suggestJobTitles(keywords: AtsKeyword[], limit = 10): SuggestedTitle[] {
  const byTitle = new Map<string, SuggestedTitle>();
  const ranked = [...keywords].filter((k) => k.selected).sort((a, b) => b.score - a.score);
  ranked.forEach((kw) => {
    const titles = TITLES_BY_TERM[canonicalAtsTerm(kw.term)] ?? [];
    titles.forEach((title, i) => {
      // The first title for a term is its most common posting; later ones count a little less.
      const add = kw.score * (1 - i * 0.15);
      const cur = byTitle.get(title) ?? { title, keywords: [], score: 0 };
      if (!cur.keywords.includes(kw.term)) cur.keywords.push(kw.term);
      cur.score += add;
      byTitle.set(title, cur);
    });
  });
  return [...byTitle.values()].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}

/** Target roles are stored as one comma-separated string. */
export function splitRoles(roles: string | undefined): string[] {
  return (roles ?? '')
    .split(/[,，]/)
    .map((r) => r.trim())
    .filter(Boolean);
}

export function toggleRole(roles: string | undefined, title: string): string {
  const list = splitRoles(roles);
  const has = list.some((r) => r.toLowerCase() === title.toLowerCase());
  return (has ? list.filter((r) => r.toLowerCase() !== title.toLowerCase()) : [...list, title]).join(', ');
}

/** Adds titles that are not there yet, keeping the user's own roles and their order. */
export function addRoles(roles: string | undefined, titles: string[]): string {
  const list = splitRoles(roles);
  const have = new Set(list.map((r) => r.toLowerCase()));
  return [...list, ...titles.filter((t) => !have.has(t.toLowerCase()))].join(', ');
}

/** Removes only the given titles; roles the user typed themselves stay. */
export function removeRoles(roles: string | undefined, titles: string[]): string {
  const drop = new Set(titles.map((t) => t.toLowerCase()));
  return splitRoles(roles)
    .filter((r) => !drop.has(r.toLowerCase()))
    .join(', ');
}
