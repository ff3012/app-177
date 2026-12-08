import { MONTH_SHORT } from '@/lib/format';

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export interface DashboardEventRowProps {
  event: { id: string; title: string; location: string | null; startsAt: Date; endsAt: Date; allDay: boolean };
  /** Farbstreifen links (Kategorie-/Ebenenfarbe, vom Aufrufer bestimmt). */
  color: string;
}

function formatEventTime(startsAt: Date, endsAt: Date, allDay: boolean): { top: string; bottom: string } {
  if (allDay) {
    return { top: startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }), bottom: 'ganztags' };
  }
  const start = startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  const end = endsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  return { top: start, bottom: `bis ${end}` };
}

/**
 * Kompakte Termin-Zeile (Dashboard V2): Abstände fluid per clamp(), Titel und Ort einzeilig mit Ellipse.
 * Der Datumsblock (Tag, Wochentag, Monatskürzel) bleibt bewusst unverändert wie zuvor.
 */
export function DashboardEventRow({ event, color }: DashboardEventRowProps) {
  const time = formatEventTime(event.startsAt, event.endsAt, event.allDay);
  return (
    <div
      className="flex items-center rounded-xl bg-white shadow-sm"
      style={{
        borderLeft: `5px solid ${color}`,
        gap: 'clamp(14px, 0.95vw, 22px)',
        padding: 'clamp(8px, 0.6vw, 16px) clamp(14px, 0.95vw, 24px)',
      }}
    >
      <div className="w-[74px] flex-none text-center">
        <div className="text-[40px] font-bold leading-none" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
          {String(event.startsAt.getDate()).padStart(2, '0')}
        </div>
        <div className="dash-section-label mt-1 font-semibold uppercase tracking-[0.09em] text-[#6c6c70]">
          {WEEKDAY_SHORT[event.startsAt.getDay()]}
        </div>
        <div className="dash-section-label font-semibold uppercase tracking-[0.09em] text-[#1c1c1e]">
          {MONTH_SHORT[event.startsAt.getMonth()]}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="dash-event-title truncate font-semibold leading-tight">{event.title}</div>
        {event.location && <div className="dash-event-sub mt-0.5 truncate leading-tight text-[#6c6c70]">{event.location}</div>}
      </div>
      <div className="flex-none text-right">
        <div className="dash-event-time font-semibold leading-none">{time.top}</div>
        <div className="dash-event-sub mt-1.5 leading-none text-[#6c6c70]">{time.bottom}</div>
      </div>
    </div>
  );
}
