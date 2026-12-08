import { describe, expect, it } from 'vitest';
import { buildIcsCalendar } from './ics';

describe('buildIcsCalendar', () => {
  it('liefert ohne Optionen weiterhin einen gültigen Kalender ohne Refresh-Hinweis', () => {
    const ics = buildIcsCalendar('Test', []);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).not.toMatch(/REFRESH-INTERVAL|X-PUBLISHED-TTL/);
  });

  it('setzt mit ttlSeconds einen Refresh-Hinweis von einer Stunde', () => {
    const ics = buildIcsCalendar('Test', [], { ttlSeconds: 3600 });
    expect(ics).toMatch(/PT1H/);
  });
});
