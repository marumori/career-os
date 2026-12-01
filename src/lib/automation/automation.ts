import { ActionItem, Application, ContactRecord, InterviewRecord, WorkspaceData, WorkspaceSettings } from '../../types';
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

/** Saturday or Sunday. */
const isWeekend = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`).getDay();
  return d === 0 || d === 6;
};

/** The same day if it is a working day, else the next Monday. */
export function onWorkingDay(iso: string): string {
  let d = iso.slice(0, 10);
  while (isWeekend(d)) d = addDays(d, 1);
  return d;
}

/** The first working day after this date. */
export function nextWorkingDay(iso: string): string {
  return onWorkingDay(addDays(iso, 1));
}

/** N days after a date, counting working days only when asked. */
export function addFollowUpDays(iso: string, days: number, workingDays: boolean): string {
  if (!workingDays) return addDays(iso, days);
  let d = iso.slice(0, 10);
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    if (!isWeekend(d)) left--;
  }
  return d;
}

/** Days without news before following up on an application in this status, or null for no reminder. */
export function followUpDaysFor(status: string, settings: WorkspaceSettings): number | null {
  if (CLOSED_STATUSES.includes(status) || status === 'Offer' || status === 'On Hold') return null;
  const rule = settings.followUpRules?.find((r) => r.status === status);
  if (rule) return rule.afterDays > 0 ? rule.afterDays : null;
  return settings.followUpUrgencyDays.warning || 7;
}

const wantsFollowUp = (app: Application) => !app.followUpMode || app.followUpMode === 'normal';

/** "follow-up:APP-1" for Applied (unchanged from earlier versions), "follow-up@Viewed:APP-1" for other statuses. */
const followUpRule = (app: Application) => (app.status === 'Applied' ? `follow-up:${app.id}` : `follow-up@${app.status}:${app.id}`);

function createFollowUp(app: Application, data: WorkspaceData, fromIso: string): ActionItem | null {
  if (!wantsFollowUp(app)) return null;
  const days = followUpDaysFor(app.status, data.settings);
  if (days === null) return null;
  const rule = followUpRule(app);
  if (hasAuto(data.actions, rule)) return null;
  const working = data.settings.followUpWorkingDays ?? false;
  let due = notBeforeToday(addFollowUpDays(fromIso || todayIso(), days, working));
  if (working) due = onWorkingDay(due);
  return localWorkspace.createAction({
    title: `Follow up: ${app.jobTitle} @ ${app.company}`,
    actionType: 'Follow Up',
    priority: 'Medium',
    status: 'Pending',
    dueDate: due,
    linkedRecordId: app.id,
    autoRule: rule,
    notes: `Added automatically: ${days} ${working ? 'working ' : ''}days with no news while ${app.status}. Change the date or delete it if you have heard back.`
  }, 'system');
}

export function afterApplicationCreated(app: Application, data: WorkspaceData): ActionItem | null {
  return createFollowUp(app, data, app.appliedDate || todayIso());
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
  } else {
    // A newer status replaces the "no news yet" follow-up of the old one, with its own timing.
    linked.filter((a) => a.autoRule?.startsWith('follow-up') && a.autoRule !== followUpRule(app)).forEach(close);
    createFollowUp(app, localWorkspace.loadAll(), todayIso());
  }
  return done;
}

/** Applications the user said not to chase (or chases together with another) lose their open automatic follow-ups. */
export function afterFollowUpModeChanged(app: Application, data: WorkspaceData): number {
  if (wantsFollowUp(app)) {
    createFollowUp(app, data, app.lastActivityAt || todayIso());
    return 0;
  }
  const open = data.actions.filter((a) => !a.deletedAt && a.autoRule?.startsWith('follow-up') && a.linkedRecordId === app.id && a.status !== 'Completed');
  open.forEach((a) => localWorkspace.updateAction(a.id, { status: 'Completed', completedAt: new Date().toISOString() }, 'system'));
  return open.length;
}

export const STILL_WAITING_NOTE = 'Still following up, no reply yet.';

/**
 * Overdue automatic follow-ups move to the next working day (or today), with a note that
 * there is still no reply, so the list shows what to do today instead of a pile of old dates.
 * Only automatic follow-ups move; to-dos the user wrote keep their dates.
 */
export function rollOverdueFollowUps(data: WorkspaceData, today = todayIso()): ActionItem[] {
  if (data.settings.rollOverdueFollowUps === false) return [];
  const working = data.settings.followUpWorkingDays ?? false;
  const target = working ? onWorkingDay(today) : today;
  const moved: ActionItem[] = [];
  for (const a of data.actions) {
    if (a.deletedAt || a.status !== 'Pending' || !a.autoRule?.startsWith('follow-up') || a.dueDate >= today) continue;
    const notes = a.notes?.includes(STILL_WAITING_NOTE) ? a.notes : [a.notes, STILL_WAITING_NOTE].filter(Boolean).join('\n');
    moved.push(localWorkspace.updateAction(a.id, { dueDate: target, notes }, 'system'));
  }
  return moved;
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
  if (app && ['Applied', 'Viewed', 'Screening'].includes(app.status) && data.settings.applicationStatuses.includes('Interviewing')) {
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

/** Active applications with no news for longer than their status allows, and nothing planned. */
export function quietApplications(data: WorkspaceData): { app: Application; days: number }[] {
  const planned = new Set(data.actions.filter((a) => !a.deletedAt && a.status !== 'Completed' && a.linkedRecordId).map((a) => a.linkedRecordId));
  return data.applications
    .filter((a) => !a.deletedAt && wantsFollowUp(a) && !planned.has(a.id))
    .map((app) => ({ app, days: Math.floor((Date.now() - new Date(app.lastActivityAt).getTime()) / DAY), limit: followUpDaysFor(app.status, data.settings) }))
    .filter((x) => x.limit !== null && x.days >= x.limit)
    .map(({ app, days }) => ({ app, days }))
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
