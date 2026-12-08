import { renderBulletinDoc, type BulletinClassNames } from '@/lib/dashboard/bulletin-render';

const BRETT_CLASSES: BulletinClassNames = {
  h3: 'dash-brett-heading mb-2 font-bold leading-tight text-white',
  p: 'dash-brett-text mb-2.5 leading-[1.45] text-[#e5e5ea]',
  ul: 'dash-brett-text mb-3 list-disc pl-[1.3em] leading-[1.45] text-[#e5e5ea]',
  li: '',
  strong: 'font-bold text-white',
  em: 'italic',
};

interface BulletinBoardProps {
  doc: unknown;
  updatedAt: Date | null;
  updatedByName: string | null;
}

/** Schwarzes Brett (Dashboard V2): dunkle Karte, nimmt die Resthöhe, unten Verlauf statt Scrollen. */
export function BulletinBoard({ doc, updatedAt, updatedByName }: BulletinBoardProps) {
  const changed = updatedAt
    ? `geändert ${updatedAt.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Vienna' })}${
        updatedByName ? ` · ${updatedByName}` : ''
      }`
    : null;

  return (
    // min-h-0 an Wurzel und Karte: die Karte muss kleiner werden können als ihr Text (sonst würde sie nie abgeschnitten und der
    // Verlauf wäre wirkungslos). Die Mindesthöhe sitzt explizit am Wurzel-div: Karten-Mindesthöhe + Kopfzeile (~28px) + gap-3 (12px) + mt-1.5-Puffer.
    <div className="mt-1.5 flex min-h-0 flex-1 flex-col gap-3" style={{ minHeight: 'calc(clamp(110px, 12vh, 260px) + 56px)' }}>
      <div className="flex flex-none items-baseline justify-between">
        <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Schwarzes Brett</span>
        {changed && <span className="dash-secondary text-[#6c6c70]">{changed}</span>}
      </div>
      <div
        className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-[#1c1c1e]"
        style={{ minHeight: 'clamp(110px, 12vh, 260px)', padding: 'clamp(16px, 1.25vw, 30px)' }}
      >
        {renderBulletinDoc(doc, BRETT_CLASSES)}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-9"
          style={{ background: 'linear-gradient(rgba(28,28,30,0), #1c1c1e)' }}
        />
      </div>
    </div>
  );
}
