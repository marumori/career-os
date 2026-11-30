import { CareerProfile } from '../../types';
import { evaluateJobAtsFit } from '../ats/atsEngine';
import { localWorkspace } from '../storage/localWorkspace';

/**
 * LinkedIn integration that runs entirely on the user's own laptop.
 *
 * Career OS never fetches LinkedIn from the server. Instead:
 *  1. We build a pre-filled LinkedIn search URL and open it in the user's own
 *     (already signed-in) browser.
 *  2. A bookmarklet reads the visible job cards on that page and sends them
 *     back to the dashboard inside the URL #fragment, which browsers never
 *     transmit to any server. The dashboard then scores and saves them locally.
 */

export interface LinkedInSearchInput {
  keywords: string;
  location: string;
  /** f_TPR value, e.g. r86400 (24h), r604800 (7d), r1209600 (14d) */
  timeRange?: string;
  permanentOnly?: boolean;
}

export function buildLinkedInSearchUrl(input: LinkedInSearchInput): string {
  const u = new URL('https://www.linkedin.com/jobs/search/');
  u.searchParams.set('keywords', input.keywords.trim());
  if (input.location.trim()) u.searchParams.set('location', input.location.trim());
  if (input.timeRange) u.searchParams.set('f_TPR', input.timeRange);
  if (input.permanentOnly) u.searchParams.set('f_JT', 'F');
  return u.toString();
}

/** Bookmarklet for a single LinkedIn job detail page. */
export function buildSingleJobBookmarklet(origin: string): string {
  const script = `(function(){var q=function(s){var e=document.querySelector(s);return e?(e.innerText||'').trim():''};var t=q('h1');var c=q('.job-details-jobs-unified-top-card__company-name, .topcard__org-name-link, a[href*="/company/"]');var l=q('.job-details-jobs-unified-top-card__bullet, .job-details-jobs-unified-top-card__primary-description-container span, .topcard__flavor--bullet');var d=q('#job-details, .jobs-description__content, .description__text').slice(0,1500);var m=location.href.match(/(?:view\\/|currentJobId=)(\\d+)/);var id=m?m[1]:'';if(!t){alert('Open a LinkedIn job page first.');return;}var p=new URLSearchParams({li_title:t,li_company:c||'LinkedIn Employer',li_location:l,li_url:id?'https://www.linkedin.com/jobs/view/'+id+'/':location.href.split('?')[0],li_id:id,li_desc:d});window.open('${origin}/#'+p.toString(),'careeros');})();`;
  return `javascript:${encodeURIComponent(script)}`;
}

/** Bookmarklet for a LinkedIn jobs SEARCH page: imports every visible card. */
export function buildSearchResultsBookmarklet(origin: string): string {
  const script = `(function(){var seen={},out=[];document.querySelectorAll('a[href*="/jobs/view/"]').forEach(function(a){var m=a.href.match(/jobs\\/view\\/(?:[^/?]*-)?(\\d+)/);if(!m||seen[m[1]])return;var card=a.closest('li')||a.parentElement;if(!card)return;var txt=function(s){var e=card.querySelector(s);return e?(e.innerText||'').trim().split('\\n')[0]:''};var t=(a.innerText||'').trim().split('\\n')[0]||txt('h3');var c=txt('.artdeco-entity-lockup__subtitle, .base-search-card__subtitle, h4');var l=txt('.artdeco-entity-lockup__caption, .job-search-card__location');t=t.replace(/^(.+?)\\s+\\1$/,'$1');if(!t)return;seen[m[1]]=1;out.push({t:t,c:c,l:l,id:m[1],u:'https://www.linkedin.com/jobs/view/'+m[1]+'/'});});if(!out.length){alert('No job cards found. Open a LinkedIn Jobs search page and scroll the list first.');return;}window.open('${origin}/#li_bulk='+encodeURIComponent(JSON.stringify(out.slice(0,60))),'careeros');})();`;
  return `javascript:${encodeURIComponent(script)}`;
}

export interface BulkJob {
  t: string;
  c: string;
  l?: string;
  u?: string;
  id?: string;
}

export function importLinkedInJobs(jobs: BulkJob[]): { added: number; skipped: number } {
  const current = localWorkspace.loadAll('init');
  const primary = current.cvVersions.find((c) => !c.deletedAt && c.isPrimary) ?? current.cvVersions[0];
  const profile: CareerProfile = {
    ...current.careerProfile,
    atsKeywords:
      primary?.atsKeywords && primary.atsKeywords.length > 0 ? primary.atsKeywords : current.careerProfile.atsKeywords
  };
  const existing = new Set<string>();
  for (const o of current.opportunities) {
    if (o.deletedAt) continue;
    if (o.requisitionId) existing.add(o.requisitionId.toLowerCase());
    existing.add(`${o.company.toLowerCase()}::${o.jobTitle.toLowerCase()}`);
  }
  let added = 0;
  let skipped = 0;
  for (const j of jobs) {
    const title = String(j.t ?? '').slice(0, 200).trim();
    const company = String(j.c ?? '').slice(0, 200).trim() || 'LinkedIn Employer';
    if (!title) continue;
    const reqId = j.id ? `LI-${String(j.id).replace(/\D/g, '')}` : undefined;
    if ((reqId && existing.has(reqId.toLowerCase())) || existing.has(`${company.toLowerCase()}::${title.toLowerCase()}`)) {
      skipped += 1;
      continue;
    }
    const location = String(j.l ?? '').slice(0, 120).trim() || profile.preferredLocation || '';
    const fit = evaluateJobAtsFit({ jobTitle: title, company, location }, profile);
    const url = j.u && /^https:\/\/www\.linkedin\.com\//.test(j.u) ? j.u : undefined;
    localWorkspace.createOpportunity({
      company,
      jobTitle: title,
      opportunityType: current.settings.opportunityTypes[0] ?? 'Permanent',
      jobSource: 'LinkedIn',
      location,
      requisitionId: reqId,
      canonicalUrl: url,
      status: fit.tier === 'priority' ? 'Interested' : 'Evaluating',
      atsFitScore: fit.score,
      atsMatchedKeywords: fit.matchedKeywords,
      atsMissingKeywords: fit.missingKeywords,
      atsBenchmarks: fit.benchmarkTags,
      notes: `[公開推論] LinkedIn search card · ATS Fit ${fit.score}/100 (title-only, open JD for full check) · ${fit.rationale}`
    });
    if (reqId) existing.add(reqId.toLowerCase());
    existing.add(`${company.toLowerCase()}::${title.toLowerCase()}`);
    added += 1;
  }
  return { added, skipped };
}

export interface SingleJobInput {
  title: string;
  company: string;
  location?: string;
  url?: string;
  linkedInId?: string;
  description?: string;
  source?: string;
}

/**
 * Save one job (from the "save this job" bookmark or a pasted JD) with an ATS fit
 * score. The job description is kept so CV Review can match against it later.
 */
/** Best guess of source, title and company from a job link (no network: we never fetch the page). */
export function guessFromJobUrl(raw: string): { source: string; title: string; company: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { source: '', title: '', company: '' };
  }
  const host = u.hostname.replace(/^www\./, '');
  const words = (slug: string) =>
    decodeURIComponent(slug)
      .replace(/[-_]+/g, ' ')
      .replace(/\b\d{5,}\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  if (/jobsdb\.com$/.test(host)) {
    // hk.jobsdb.com/job/12345678 or /hk/en/job/financial-controller-1234567
    const slug = /\/job\/([^/?#]+)/.exec(u.pathname)?.[1] ?? '';
    return { source: 'JobsDB', title: /[a-z]/i.test(slug) ? words(slug) : '', company: '' };
  }
  if (/linkedin\.com$/.test(host)) {
    const slug = /\/jobs\/view\/([^/?#]+)/.exec(u.pathname)?.[1] ?? '';
    const t = /[a-z]/i.test(slug) ? words(slug.replace(/-at-.+$/, '')) : '';
    const c = /-at-(.+?)(?:-\d+)?$/.exec(slug)?.[1];
    return { source: 'LinkedIn', title: t, company: c ? words(c) : '' };
  }
  if (/indeed\./.test(host)) return { source: 'Indeed', title: '', company: '' };
  if (/workday|myworkdayjobs|successfactors|taleo|greenhouse|lever\.co|smartrecruiters/.test(host)) {
    const parts = u.pathname.split('/').filter(Boolean);
    const slug = parts.reverse().find((p) => /[a-z]{3,}-[a-z]{3,}/i.test(p)) ?? '';
    return { source: 'Company Website', title: slug ? words(slug) : '', company: '' };
  }
  const brand = host.split('.').slice(-3).find((p) => !/^(careers?|jobs|apply|hk|com|www|co|org|net)$/.test(p)) ?? '';
  return { source: 'Company Website', title: '', company: brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : '' };
}

export function saveSingleJob(input: SingleJobInput): { status: 'added' | 'duplicate'; score?: number; id?: string } {
  const current = localWorkspace.loadAll('init');
  const primary = current.cvVersions.find((c) => !c.deletedAt && c.isPrimary) ?? current.cvVersions.find((c) => !c.deletedAt);
  const profile: CareerProfile = {
    ...current.careerProfile,
    atsKeywords: primary?.atsKeywords?.length ? primary.atsKeywords : current.careerProfile.atsKeywords
  };
  const title = input.title.trim().slice(0, 200);
  const company = (input.company.trim() || 'Unknown company').slice(0, 200);
  const url = (input.url || '').trim().split('?')[0];
  const liId = (input.linkedInId || /\/jobs\/view\/(\d+)/.exec(url)?.[1] || '').replace(/\D/g, '');
  const dup = current.opportunities.find(
    (o) =>
      !o.deletedAt &&
      ((liId && o.requisitionId?.toLowerCase() === `li-${liId}`) ||
        (url && o.canonicalUrl?.split('?')[0].toLowerCase() === url.toLowerCase()) ||
        (o.company.toLowerCase() === company.toLowerCase() && o.jobTitle.toLowerCase() === title.toLowerCase()))
  );
  const description = (input.description || '').trim().slice(0, 8000);
  if (dup) {
    if (description && !dup.jobDescription) localWorkspace.updateOpportunity(dup.id, { jobDescription: description });
    return { status: 'duplicate', id: dup.id, score: dup.atsFitScore };
  }
  const location = (input.location || '').trim() || profile.preferredLocation || '';
  const fit = evaluateJobAtsFit({ jobTitle: title, company, location, descriptionSnippet: description }, profile);
  const isLinkedIn = /linkedin\.com/i.test(url) || input.source === 'LinkedIn';
  const created = localWorkspace.createOpportunity({
    company,
    jobTitle: title,
    opportunityType: current.settings.opportunityTypes[0] ?? 'Permanent',
    jobSource: isLinkedIn ? 'LinkedIn' : input.source || 'Other',
    location,
    requisitionId: liId ? `LI-${liId}` : undefined,
    canonicalUrl: /^https:\/\//.test(url) ? url : undefined,
    status: fit.tier === 'priority' ? 'Interested' : 'Evaluating',
    atsFitScore: fit.score,
    atsMatchedKeywords: fit.matchedKeywords,
    atsMissingKeywords: fit.missingKeywords,
    atsBenchmarks: fit.benchmarkTags,
    jobDescription: description || undefined,
    notes: `${description ? '[已驗證：JD]' : '[公開推論]'} ATS Fit ${fit.score}/100 · ${fit.rationale}`
  });
  return { status: 'added', score: fit.score, id: created.id };
}
