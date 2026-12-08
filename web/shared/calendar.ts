import type { Ticket } from './types';

const stamp = (iso: string) =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const escapeText = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[,;]/g, (c) => '\\' + c);
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '',
    size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      result += '\r\n ';
      size = 1;
    }
    result += char;
    size += bytes;
  }
  return result;
}
export function calendarText(r: Ticket) {
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Acme//Service Requests//EN',
      'BEGIN:VEVENT',
      'UID:' + r.id + '@service-request-tracker',
      'DTSTAMP:' + stamp(r.updatedAt),
      'DTSTART:' + stamp(r.dueAt),
      'SUMMARY:' + escapeText('Due: ' + r.title),
      'LOCATION:' + escapeText(r.branch.name),
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
export function downloadDeadline(r: Ticket) {
  const url = URL.createObjectURL(
    new Blob([calendarText(r)], { type: 'text/calendar;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'request-' + r.id + '.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
