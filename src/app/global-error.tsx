'use client';

import { ErrorRecovery } from '@/components/error-recovery';

// Fängt Fehler im Root-Layout selbst ab (error.tsx greift dort nicht) und ersetzt dann das ganze Dokument.
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="de">
      <body style={{ margin: 0 }}>
        <ErrorRecovery error={error} />
      </body>
    </html>
  );
}
