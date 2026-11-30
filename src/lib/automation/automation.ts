import { ActionItem, Application, ContactRecord, InterviewRecord, WorkspaceData } from '../../types';
import { localWorkspace } from '../storage/localWorkspace';

/**
 * The small chores that follow from something the user already told us, done
 * for them: a follow-up after applying, prep and thank-you to-dos around an
 * interview, closing those to-dos when the application ends, and keeping the
 * person who wrote to them as a contact. Every to-do made here is tagged with
 * `autoRule`, so it is never made twice and can be tidied up later.
 */

export const CLOSED_STATUSES = ['Rejected', 'Withdrawn', 'Accepted'];
const DAY = 86_400_000;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const todayIso = () => isoDate(new Date());

function addDays(dateIso: string, days: number): string {
  const base = new Date(`${dateIso.slice(0, 10)}T12:00:00`);
  return isoDate(new Date(base.getTime() + days * DAY));
}

/** Never schedule a new to-do in the past. */
const notBeforeToday = (d: string) => (d < todayIso() ? todayIso() : d);

function pendingAuto(actions: ActionItem[], rule: string): ActionItem | undefined {
  return actions.find((a) => !a.deletedAt && a.autoRule === rule && a.status !== 'Completed');
}

function hasAuto(actions: ActionItem[], rule: string): boolean {
  return actions.some((a) => !a.deletedAt && a.autoRule === rule);
}

export function afterApplicationCreated(app: Application, data: WorkspaceData): ActionItem | null {
  if (CLOSED_STATUSES.includes(app.status)) return null;
  const rule = `follow-up:${app.id}`;
  if (hasAuto(data.actions, rule)) return null;
  const days = data.settings.followUpUrgencyDays.warning || 7;
  return localWorkspace.createAction({
    title: `Follow up: ${app.jobTitle} @ ${app.company}`,
    actionType: 'Follow Up',
    priority: 'Medium',
    status: 'Pending',
    dueDate: notBeforeToday(addDays(app.appliedDate || todayIso(), days)),
    linkedRecordId: app.id,
    autoRule: rule,
    notes: `Added automatically ${days} days after applying. Change the date or delete it if you have heard back.`
  }, 'system');
}

/**
 * When an application closes, its open automatic to-dos are no longer needed.
 * When it moves forward, the "no reply yet" follow-up is done.
 */
export function afterApplicationStatusChanged(app: Application, prevStatus: string, data: WorkspaceData): number {
  if (prevStatus === app.status) return 0;
  const linked = data.actions.filter((a) => !a.deletedAt && a.autoRule && a.status !== 'Completed' && a.autoRule.endsWith(app.id));
  const ivIds = new Set(data.interviews.filter((i) => i.linkedApplicationId === app.id).map((i) => i.id));
  const ivLinked = data.actions.filter((a) => !a.deletedAt && a.autoRule && a.status !== 'Completed' && ivIds.has(a.autoRule.split(':')[1]));
  let done = 0;
  const close = (a: ActionItem) => {
    localWorkspace.updateAction(a.id, { status: 'Completed', completedAt: new Date().toISOString() }, 'system');
    done++;
  };
  if (CLOSED_STATUSES.includes(app.status)) {
    // Keep a thank-you note that is still worth sending after a rejection? No: the process is over.
    [...linked, ...ivLinked].forEach(close);
  } else if (app.status !== 'Applied') {
    linked.filter((a) => a.autoRule === `follow-up:${app.id}`).forEach(close);
  }
  return done;
}

export function afterInterviewCreated(iv: InterviewRecord, data: WorkspaceData): { actions: ActionItem[]; movedTo?: string } {
  const out: ActionItem[] = [];
  const day = iv.scheduledAt.slice(0, 10);
  const linked = iv.linkedApplicationId ?? iv.id;
  if (!hasAuto(data.actions, `prep:${iv.id}`) && day >= todayIso()) {
    out.push(
      localWorkspace.createAction({
        title: `Prepare for ${iv.company} interview (${iv.roundName})`,
        actionType: 'Interview Prep',
        priority: 'High',
        status: 'Pending',
        dueDate: notBeforeToday(addDays(day, -1)),
        linkedRecordId: linked,
        autoRule: `prep:${iv.id}`
      }, 'system')
    );
  }
  if (!hasAuto(data.actions, `thanks:${iv.id}`)) {
    out.push(
      localWorkspace.createAction({
        title: `Send a thank-you note to ${iv.company}`,
        actionType: 'Thank You Note',
        priority: 'Medium',
        status: 'Pending',
        dueDate: notBeforeToday(addDays(day, 1)),
        linkedRecordId: linked,
        autoRule: `thanks:${iv.id}`
      }, 'system')
    );
  }
  // Being invited to interview moves the application forward.
  let movedTo: string | undefined;
  const app = data.applications.find((a) => a.id === iv.linkedApplicationId && !a.deletedAt);
  if (app && ['Applied', 'Screening'].includes(app.status) && data.settings.applicationStatuses.includes('Interviewing')) {
    localWorkspace.updateApplication(app.id, { status: 'Interviewing' }, true, 'system');
    afterApplicationStatusChanged({ ...app, status: 'Interviewing' }, app.status, localWorkspace.loadAll());
    movedTo = 'Interviewing';
  }
  return { actions: out, movedTo };
}

/** What the application's status should probably become after an interview result. */
export function suggestStatusFromInterview(iv: InterviewRecord, app: Application | undefined): string | null {
  if (!app || CLOSED_STATUSES.includes(app.status)) return null;
  if (iv.status === 'Rejected' && app.status !== 'Rejected') return 'Rejected';
  if (iv.status === 'Passed' && !['Interviewing', 'Offer'].includes(app.status)) return 'Interviewing';
  return null;
}

/** When an interview is cancelled, its prep to-do goes away. */
export function afterInterviewStatusChanged(iv: InterviewRecord, data: WorkspaceData): void {
  if (iv.status !== 'Cancelled') return;
  for (const rule of [`prep:${iv.id}`, `thanks:${iv.id}`]) {
    const a = pendingAuto(data.actions, rule);
    if (a) localWorkspace.updateAction(a.id, { status: 'Completed', completedAt: new Date().toISOString() }, 'system');
  }
}

/** Active applications with no news for a while and nothing planned. */
export function quietApplications(data: WorkspaceData): { app: Application; days: number }[] {
  const warn = data.settings.followUpUrgencyDays.warning || 7;
  const planned = new Set(data.actions.filter((a) => !a.deletedAt && a.status !== 'Completed' && a.linkedRecordId).map((a) => a.linkedRecordId));
  return data.applications
    .filter((a) => !a.deletedAt && !CLOSED_STATUSES.includes(a.status) && a.status !== 'Offer' && !planned.has(a.id))
    .map((app) => ({ app, days: Math.floor((Date.now() - new Date(app.lastActivityAt).getTime()) / DAY) }))
    .filter((x) => x.days >= warn)
    .sort((a, b) => b.days - a.days);
}

export function addFollowUpNow(app: Application): ActionItem {
  return localWorkspace.createAction({
    title: `Follow up: ${app.jobTitle} @ ${app.company}`,
    actionType: 'Follow Up',
    priority: 'High',
    status: 'Pending',
    dueDate: todayIso(),
    linkedRecordId: app.id
  });
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const FREE_MAIL = /@(gmail|outlook|hotmail|yahoo|icloud|live|me|qq|163|proton(mail)?)\./i;
const NO_REPLY = /^(no-?reply|do-?not-?reply|notifications?|jobs|careers|talent|recruit(ment|ing)?|hr|info|admin|mailer-daemon)@/i;

/** "Kelvin Hays <kelvin@michaelpage.com.hk>" → name and email. Returns null for system senders. */
export function parseSender(sender: string): { name: string; email?: string } | null {
  const s = sender.trim();
  if (!s) return null;
  const email = EMAIL.exec(s)?.[0];
  if (email && NO_REPLY.test(email)) return null;
  let name = s.replace(/<[^>]*>/, '').replace(EMAIL, '').replace(/["']/g, '').trim();
  if (!name && email) {
    const local = email.split('@')[0];
    if (!/[._-]/.test(local)) return null; // "hr@" style mailboxes are not people
    name = local
      .split(/[._-]/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  }
  if (!name || /^(email|whatsapp|linkedin|other|job portal|ai patrol)$/i.test(name) || name.length > 80) return null;
  return { name, email };
}

/**
 * Keeps the person behind a message as a contact linked to the application.
 * Reuses an existing contact with the same email (or same name at the same company).
 */
export function upsertContactFromSender(sender: string, app: Application, data: WorkspaceData): { contact: ContactRecord; created: boolean } | null {
  const who = parseSender(sender);
  if (!who) return null;
  const now = new Date().toISOString();
  const lower = (x?: string) => (x ?? '').trim().toLowerCase();
  const existing = data.contacts.find(
    (c) => !c.deletedAt && ((who.email && lower(c.email) === lower(who.email)) || (lower(c.fullName) === lower(who.name) && lower(c.company) === lower(app.company)))
  );
  if (existing) {
    const ids = Array.from(new Set([...(existing.linkedApplicationIds ?? []), app.id]));
    localWorkspace.updateContact(existing.id, { linkedApplicationIds: ids, lastContactedAt: now, email: existing.email || who.email });
    return { contact: { ...existing, linkedApplicationIds: ids }, created: false };
  }
  const agencyDomain = who.email && !FREE_MAIL.test(who.email) ? who.email.split('@')[1] : '';
  const company = agencyDomain && !agencyDomain.includes(app.company.toLowerCase().replace(/\s+/g, '')) ? agencyDomain.split('.')[0] : app.company;
  const contact = localWorkspace.createContact({
    fullName: who.name,
    company: company.charAt(0).toUpperCase() + company.slice(1),
    relationshipType: 'Recruiter',
    email: who.email,
    linkedApplicationIds: [app.id],
    lastContactedAt: now,
    notes: `Added from a message about ${app.jobTitle} @ ${app.company}.`
  });
  return { contact, created: true };
}
