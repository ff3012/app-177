'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveMonthlyDuty } from './actions';

interface DutyValues {
  vehicleCleaning: string;
  socialEvening: string;
}

interface MonthlyDutiesFormProps {
  organizationId: string;
  months: { month: string; label: string; values: DutyValues }[];
}

const FIELD_MAX = 80;

/** Diensteinteilung: Monats-Chips (aktueller + zwei Folgemonate), je Monat zwei Freitextfelder, Speichern je Monat. */
export function MonthlyDutiesForm({ organizationId, months }: MonthlyDutiesFormProps) {
  const [activeMonth, setActiveMonth] = useState(months[0].month);
  const [saved, setSaved] = useState<Record<string, DutyValues>>(() => Object.fromEntries(months.map((m) => [m.month, m.values])));
  const [drafts, setDrafts] = useState<Record<string, DutyValues>>(() => Object.fromEntries(months.map((m) => [m.month, m.values])));
  const [pending, startTransition] = useTransition();

  const draft = drafts[activeMonth];
  const isDirty = (month: string) =>
    drafts[month].vehicleCleaning !== saved[month].vehicleCleaning || drafts[month].socialEvening !== saved[month].socialEvening;

  function selectMonth(month: string) {
    if (month === activeMonth) return;
    if (isDirty(activeMonth) && !window.confirm('Ungespeicherte Änderungen in diesem Monat verwerfen?')) return;
    // Beim Wechsel wird der verlassene Monat auf den gespeicherten Stand zurückgesetzt.
    setDrafts((current) => ({ ...current, [activeMonth]: saved[activeMonth] }));
    setActiveMonth(month);
  }

  function update(field: keyof DutyValues, value: string) {
    setDrafts((current) => ({ ...current, [activeMonth]: { ...current[activeMonth], [field]: value } }));
  }

  function save() {
    const month = activeMonth;
    const values = drafts[month];
    startTransition(async () => {
      try {
        const result = await saveMonthlyDuty(organizationId, month, values.vehicleCleaning, values.socialEvening);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        setSaved((current) => ({ ...current, [month]: values }));
        toast.success('Diensteinteilung gespeichert.');
      } catch {
        toast.error('Änderung konnte nicht gespeichert werden.');
      }
    });
  }

  return (
    <div className="rounded-lg bg-surface-sunken p-4">
      <div role="group" aria-label="Monat" className="mb-4 flex flex-wrap gap-2">
        {months.map((m) => {
          const active = m.month === activeMonth;
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={active}
              onClick={() => selectMonth(m.month)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                active ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card hover:bg-white'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Verantwortlich Fahrzeugreinigung
          <Input
            value={draft.vehicleCleaning}
            maxLength={FIELD_MAX}
            onChange={(event) => update('vehicleCleaning', event.target.value)}
            placeholder="z. B. Gruppe 2 · Thomas Wagner, Julia Reiter"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Verantwortlich Kameradschaftsabend
          <Input
            value={draft.socialEvening}
            maxLength={FIELD_MAX}
            onChange={(event) => update('socialEvening', event.target.value)}
            placeholder="z. B. Fr 21.08. · Andrea Gruber, Florian Krebs"
          />
        </label>
      </div>

      <p className="mt-3 text-xs text-ink-faint">
        Ein leeres Feld wird auf dem Dashboard nicht angezeigt. Folgemonate lassen sich vorab befüllen. Wird öffentlich im
        Feuerwehrhaus angezeigt, keine Telefonnummern oder Gesundheitsdaten eintragen.
      </p>

      <div className="mt-4 flex justify-end">
        <Button type="button" onClick={save} disabled={pending || !isDirty(activeMonth)}>
          {pending ? 'Speichern…' : 'Speichern'}
        </Button>
      </div>
    </div>
  );
}
