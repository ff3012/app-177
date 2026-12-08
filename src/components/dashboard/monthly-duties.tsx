interface MonthlyDutiesProps {
  monthLabel: string;
  vehicleCleaning: string | null;
  socialEvening: string | null;
}

function DutyTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white px-[18px] py-[14px] shadow-sm" style={{ borderTop: '4px solid #1c1c1e' }}>
      <div className="dash-section-label mb-2 font-semibold uppercase tracking-[0.1em] text-[#6c6c70]">{label}</div>
      <div className="dash-duty-value line-clamp-2 font-semibold leading-[1.3]">{value}</div>
    </div>
  );
}

/** Diensteinteilung (Dashboard V2): zwei Kacheln; ein leeres Feld lässt seine Kachel entfallen (die andere füllt die Breite). */
export function MonthlyDuties({ monthLabel, vehicleCleaning, socialEvening }: MonthlyDutiesProps) {
  const tiles = [
    vehicleCleaning ? { key: 'cleaning', label: 'Fahrzeugreinigung', value: vehicleCleaning } : null,
    socialEvening ? { key: 'evening', label: 'Kameradschaftsabend', value: socialEvening } : null,
  ].filter((tile): tile is { key: string; label: string; value: string } => tile !== null);
  if (tiles.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-none flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Diensteinteilung</span>
        <span className="dash-secondary text-[#6c6c70]">{monthLabel}</span>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
        {tiles.map((tile) => (
          <DutyTile key={tile.key} label={tile.label} value={tile.value} />
        ))}
      </div>
    </div>
  );
}
