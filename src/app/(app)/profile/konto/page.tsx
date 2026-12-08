import { requireUser } from '@/lib/auth/session';
import { DeleteAccountForm } from './delete-account-form';

export default async function KontoLoeschenPage() {
  await requireUser();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] font-bold text-ink">Konto löschen</h1>
      <div className="max-w-[640px] space-y-3 text-[15px] text-ink-muted">
        <p>
          Mit der Löschung wird dein Konto sofort deaktiviert und du wirst abgemeldet. Dein Name, deine E-Mail-Adresse,
          deine Telefonnummer, deine Atemschutz-Daten, deine Mitgliedschaften und deine Push-Geräte werden entfernt.
          Deine bevorstehenden Fahrzeug-Reservierungen werden storniert.
        </p>
        <p>
          Eintragungen, die als Nachweis erhalten bleiben müssen (zum Beispiel Flugbuch, Tätigkeits- und
          Übungsberichte, Termine, Fotos), bleiben bestehen, zeigen aber nur noch „Gelöschtes Mitglied“.
        </p>
        <p className="font-semibold text-ink">Das lässt sich nicht rückgängig machen.</p>
      </div>
      <DeleteAccountForm />
    </div>
  );
}
