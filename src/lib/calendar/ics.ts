import { InterviewRecord } from '../../types';

/** Escapes text for an iCalendar property value (RFC 5545 §3.3.11). */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds lines longer than 75 octets, as calendar apps expect. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * scheduledAt is a local Hong Kong time without an offset ("2026-12-03T14:30").
 * It is written with TZID so phones show it at the right time whatever zone they are in.
 */
function localStamp(scheduledAt: string): string {
  const [d, t = '09:00'] = scheduledAt.split('T');
  return `${d.replace(/-/g, '')}T${t.slice(0, 5).replace(':', '')}00`;
}

function endStamp(scheduledAt: string, minutes: number): string {
  const [d, t = '09:00'] = scheduledAt.split('T');
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  const base = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h, m + minutes));
  return `${base.toISOString().slice(0, 10).replace(/-/g, '')}T${base.toISOString().slice(11, 16).replace(':', '')}00`;
}

export function interviewToIcs(iv: InterviewRecord, timezone = 'Asia/Hong_Kong', minutes = 60): string {
  const isLink = /^https?:\/\//i.test(iv.locationOrLink ?? '');
  const description = [
    `${iv.roundName} (${iv.interviewType})`,
    iv.interviewerNames ? `With: ${iv.interviewerNames}` : '',
    isLink ? `Join: ${iv.locationOrLink}` : '',
    iv.prepNotes ? `Prep: ${iv.prepNotes}` : ''
  ]
    .filter(Boolean)
    .join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Career OS//Interviews//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${iv.id}@career-os`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART;TZID=${timezone}:${localStamp(iv.scheduledAt)}`,
    `DTEND;TZID=${timezone}:${endStamp(iv.scheduledAt, minutes)}`,
    `SUMMARY:${esc(`Interview: ${iv.company} – ${iv.jobTitle}`)}`,
    iv.locationOrLink ? `LOCATION:${esc(iv.locationOrLink)}` : '',
    isLink ? `URL:${iv.locationOrLink}` : '',
    description ? `DESCRIPTION:${esc(description)}` : '',
    iv.status === 'Cancelled' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Interview tomorrow',
    'TRIGGER:-P1D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Interview in 1 hour',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean);
  return lines.map(fold).join('\r\n') + '\r\n';
}

export const icsFileName = (iv: InterviewRecord) =>
  `interview-${iv.company.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'career-os'}-${iv.scheduledAt.slice(0, 10)}.ics`;

/**
 * A link that opens Google Calendar's "new event" page already filled in. Nothing is
 * written until the user presses Save there, and no extra Google permission is needed.
 */
export function interviewToGoogleCalendarUrl(iv: InterviewRecord, timezone = 'Asia/Hong_Kong', minutes = 60): string {
  const isLink = /^https?:\/\//i.test(iv.locationOrLink ?? '');
  const details = [
    `${iv.roundName} (${iv.interviewType})`,
    iv.interviewerNames ? `With: ${iv.interviewerNames}` : '',
    isLink ? `Join: ${iv.locationOrLink}` : '',
    iv.prepNotes ? `Prep: ${iv.prepNotes}` : ''
  ]
    .filter(Boolean)
    .join('\n');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Interview: ${iv.company} – ${iv.jobTitle}`,
    dates: `${localStamp(iv.scheduledAt)}/${endStamp(iv.scheduledAt, minutes)}`,
    ctz: timezone
  });
  if (details) params.set('details', details);
  if (iv.locationOrLink) params.set('location', iv.locationOrLink);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
