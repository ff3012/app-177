'use client';

import { CopyLinkButton } from '@/components/ui/copy-link-button';
import { createOwnIcalToken, regenerateOwnIcalToken } from './actions';

interface IcalPanelProps {
  /** null = noch nie angefordert. */
  urls: { https: string; webcal: string } | null;
  createdAtLabel: string | null;
}

export function IcalPanel({ urls, createdAtLabel }: IcalPanelProps) {
  if (!urls) {
    return (
      <form action={createOwnIcalToken}>
        <button
          type="submit"
          className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Erstelle iCAL URL
        </button>
      </form>
    );
  }

  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <div>
        <div className="mb-1 text-sm font-semibold text-ink">Dein persönlicher Link</div>
        <div className="flex items-start gap-2">
          <p className="flex-1 break-all rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm text-ink">
            {urls.https}
          </p>
          <CopyLinkButton text={urls.https} />
        </div>
        {createdAtLabel && <p className="mt-1 text-[13px] text-ink-muted">Erstellt am {createdAtLabel}</p>}
      </div>

      <a href={urls.webcal} className="text-sm font-medium text-brand hover:underline">
        In Kalender-App öffnen (webcal)
      </a>

      <form
        action={regenerateOwnIcalToken}
        onSubmit={(event) => {
          if (!window.confirm('Der bisherige Link funktioniert danach nicht mehr. Wirklich neu generieren?')) {
            event.preventDefault();
          }
        }}
      >
        <button type="submit" className="text-sm font-medium text-danger hover:underline">
          Neu generieren
        </button>
        <p className="mt-1 text-[13px] text-ink-muted">
          Nur nötig, wenn jemand Unbefugtes den Link bekommen hat. Danach musst du den neuen Link in deiner Kalender-App
          erneut eintragen.
        </p>
      </form>
    </div>
  );
}
