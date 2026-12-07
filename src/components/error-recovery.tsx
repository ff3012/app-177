'use client';

import { useEffect } from 'react';
import { shouldAutoReload } from '@/lib/error-recovery';

const STORAGE_KEY = 'app17-auto-reload-at';

/**
 * Fehler-Bildschirm für nicht abgefangene Fehler im Browser-Teil der App (ersetzt die englische Next.js-Meldung
 * "Application error: a client-side exception has occurred"). Typische Ursachen: ein JavaScript-Stück, das nach einem
 * Deploy nicht mehr existiert, oder ein veralteter Zwischenspeicher. Ein einmaliges Neuladen behebt das praktisch
 * immer - deshalb wird beim ersten Fehler automatisch neu geladen (höchstens einmal je 30 Sekunden, siehe
 * shouldAutoReload) und sonst ein Knopf angeboten. Bewusst nur Inline-Styles: global-error.tsx ersetzt das Root-Layout,
 * dort sind die Tailwind-Stile nicht garantiert geladen.
 */
export function ErrorRecovery({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error('Client-Fehler:', error.message);
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      const last = raw === null ? null : Number(raw);
      if (shouldAutoReload(Date.now(), last)) {
        window.sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // sessionStorage nicht verfügbar: dann bleibt es beim Knopf, kein automatisches Neuladen.
    }
  }, [error]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 24,
        textAlign: 'center',
        background: '#f6f6f7',
        color: '#1c1c1e',
        fontFamily: 'system-ui, -apple-system, Roboto, sans-serif',
      }}
    >
      <p style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Die Seite konnte nicht geladen werden.</p>
      <p style={{ margin: 0, fontSize: 15, color: '#555' }}>Bitte neu laden. Falls das nicht hilft, die App schließen und neu öffnen.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{ padding: '10px 20px', borderRadius: 8, border: 'none', background: '#e4322b', color: '#fff', fontSize: 15 }}
      >
        Neu laden
      </button>
    </div>
  );
}
