'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CopyLinkButton } from '@/components/ui/copy-link-button';
import { AdminOrgMultiSelect } from '@/components/admin/admin-org-multiselect';
import { OrgSearchSelect } from '@/components/admin/org-search-select';
import { formatRelativeDate } from '@/lib/format';
import { mcpRank, type McpAccessLevel } from '@/lib/mcp/access';
import { DRONE_ROLE_OPTIONS, userSchema, type DroneRoleOption, type UserInput } from '@/lib/validation/user.schema';
import { createUser, updateUser, deleteUser, sendPasswordResetEmailToUser, resendActivationEmailToUser, revokeMcpTokens } from '@/app/(app)/admin/benutzer/actions';
import { getIcalLinkForUser, regenerateIcalLinkForUser } from '@/app/(app)/admin/benutzer/ical-actions';
import type { AdminIcalInfo } from '@/lib/calendar/ical-token-access';

const RESET_COOLDOWN_MS = 60_000;

interface OrganizationOption {
  id: string;
  name: string;
  abschnittName?: string;
  isActive?: boolean;
}

interface DienstgradOption {
  id: string;
  kurzform: string;
  bezeichnung: string;
}

export interface UserSheetTarget {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  stbNr: string;
  phone: string;
  isActive: boolean;
  istAtemschutzgeraeteTraeger: boolean;
  dienstgradId: string;
  homeOrganizationId: string;
  homeOrgName: string;
  secondaryOrganizationId: string;
  secondaryDienstgradId: string;
  adminOrgIds: string[];
  droneRole: DroneRoleOption;
  droneGroupId: string | null;
  a1a3LizenzAm: string;
  a2LizenzAm: string;
  stuetzpunktausbildungAm: string;
  bos1AusbildungAm: string;
  bos2AusbildungAm: string;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  isBezirksAdmin: boolean;
  isBezirksDrohnenAdmin: boolean;
  mcpAccess: McpAccessLevel;
}

interface UserFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  organizations: OrganizationOption[];
  /** Finding 1 (final-review, issue #21): erweiterte Liste nur für "Zweite Feuerwehr" - siehe
   * Kommentar an der gleichnamigen Prop in user-management-section.tsx. "Admin für"/Heimat-Feuerwehr
   * verwenden weiterhin unverändert `organizations`. */
  secondaryOrganizationOptions: OrganizationOption[];
  dienstgrade: DienstgradOption[];
  droneGroups: { id: string; name: string; isActive: boolean }[];
  viewerIsBezirksAdmin: boolean;
  viewerIsBezirksDrohnenAdmin: boolean;
  viewerMcpAccess: McpAccessLevel;
  target?: UserSheetTarget;
  onSaved: () => void;
}

const DRONE_ROLE_LABELS: Record<DroneRoleOption, string> = {
  NONE: 'Kein',
  PILOT: 'Mitglied',
  ADMIN: 'Admin',
};

const MCP_ACCESS_LABELS: Record<McpAccessLevel, string> = {
  NONE: 'Kein',
  READ: 'Lesen',
  WRITE: 'Schreiben',
};

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <span className="mb-3 block text-[11px] font-semibold uppercase tracking-[.13em] text-ink-faint">{children}</span>;
}

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[13px] font-medium text-ink">
      {children}
    </label>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-danger">{message}</p>;
}

function buildDefaultValues(
  target: UserSheetTarget | undefined,
  mode: 'create' | 'edit',
  organizations: OrganizationOption[],
): UserInput {
  return {
    firstName: target?.firstName ?? '',
    lastName: target?.lastName ?? '',
    email: target?.email ?? '',
    stbNr: target?.stbNr ?? '',
    phone: target?.phone ?? (mode === 'create' ? '+43' : ''),
    isActive: target ? target.isActive : mode === 'create' ? false : true,
    istAtemschutzgeraeteTraeger: target?.istAtemschutzgeraeteTraeger ?? false,
    dienstgradId: target?.dienstgradId ?? '',
    homeOrganizationId: target?.homeOrganizationId ?? organizations[0]?.id ?? '',
    secondaryOrganizationId: target?.secondaryOrganizationId ?? '',
    secondaryDienstgradId: target?.secondaryDienstgradId ?? '',
    adminOrgIds: target?.adminOrgIds ?? [],
    droneRole: target?.droneRole ?? 'NONE',
    droneGroupId: target?.droneGroupId ?? null,
    a1a3LizenzAm: target?.a1a3LizenzAm ?? '',
    a2LizenzAm: target?.a2LizenzAm ?? '',
    stuetzpunktausbildungAm: target?.stuetzpunktausbildungAm ?? '',
    bos1AusbildungAm: target?.bos1AusbildungAm ?? '',
    bos2AusbildungAm: target?.bos2AusbildungAm ?? '',
    isBezirksAdmin: target?.isBezirksAdmin ?? false,
    isBezirksDrohnenAdmin: target?.isBezirksDrohnenAdmin ?? false,
    mcpAccess: target?.mcpAccess ?? 'NONE',
    sendWelcomeEmail: true,
  };
}

/**
 * Benutzerverwaltung-Brief.md: Sheet-Geometrie in drei feste Bereiche + eine scrollende Mitte
 * (Kopf / "Zugang aktiv"-Leiste / scrollender Inhalt / klebender Fuß) - die Leiste liegt bewusst
 * AUSSERHALB des <form>-Elements (react-hook-form's handleSubmit liest trotzdem ihren Wert, da
 * beide denselben control-Kontext teilen, nicht die DOM-Verschachtelung unter <form>). Ersetzt
 * Verwaltung-Brief.md's ursprüngliche vier gleichrangigen Abschnitte durch die vom Brief
 * verlangte Feldpaarung (Person), den entfernten Passwort-Eingabe (ersetzt durch
 * Reset-Mail-Aktion), die Mehrfachauswahl "Admin für" und den neuen Block "Funktionen und
 * Ausbildung" (Atemschutz + segmentierte Drohnengruppen-Auswahl).
 */
export function UserFormSheet({
  open,
  onOpenChange,
  mode,
  organizations,
  secondaryOrganizationOptions,
  dienstgrade,
  droneGroups,
  target,
  onSaved,
  viewerIsBezirksAdmin,
  viewerIsBezirksDrohnenAdmin,
  viewerMcpAccess,
}: UserFormSheetProps) {
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | undefined>();
  const [activationLink, setActivationLink] = useState<string | undefined>();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [invitePending, setInvitePending] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [revokePending, setRevokePending] = useState(false);
  const resetCooldownRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    setError,
    formState: { errors, isDirty },
  } = useForm<UserInput>({
    resolver: zodResolver(userSchema),
    mode: 'onBlur',
    defaultValues: buildDefaultValues(target, mode, organizations),
  });

  // UserFormSheet ist eine einzige, dauerhaft gemountete Instanz (anders als die frühere
  // UserForm-Seite, die bei jeder Bearbeitung frisch neu gemountet wurde) - react-hook-form liest
  // defaultValues aber nur einmal beim allerersten useForm()-Aufruf. Ohne dieses reset() beim
  // Öffnen bleiben die Feldwerte für immer auf dem Stand des ersten je geöffneten Benutzers eingefroren,
  // egal welche Zeile danach angeklickt wird (GitHub issue #7).
  useEffect(() => {
    if (!open) return;
    reset(buildDefaultValues(target, mode, organizations));
    setServerError(undefined);
    setActivationLink(undefined);
    setResetSent(false);
    if (resetCooldownRef.current) clearTimeout(resetCooldownRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target?.id, mode]);

  useEffect(() => {
    return () => {
      if (resetCooldownRef.current) clearTimeout(resetCooldownRef.current);
    };
  }, []);

  const sendWelcomeEmail = watch('sendWelcomeEmail');
  const isActive = watch('isActive');
  const email = watch('email');
  const droneRole = watch('droneRole');
  const isBezirksDrohnenAdmin = watch('isBezirksDrohnenAdmin');
  const secondaryOrganizationId = watch('secondaryOrganizationId');
  const a1a3LizenzAm = watch('a1a3LizenzAm');
  const a2LizenzAm = watch('a2LizenzAm');
  const stuetzpunktausbildungAm = watch('stuetzpunktausbildungAm');
  const bos1AusbildungAm = watch('bos1AusbildungAm');

  // Ein Bezirks-Drohnenadmin verwaltet per Definition alle Drohnengruppen bezirksweit - die
  // segmentierte Drohnengruppen-Auswahl unten wird auf "Admin" fixiert (siehe die gesperrten
  // Optionen dort), da userSchema's eigenes .refine() ohnehin verlangt, dass droneRole === 'ADMIN'
  // ist, sobald isBezirksDrohnenAdmin gesetzt ist - ohne dieses Erzwingen könnte die Validierung
  // fehlschlagen, obwohl der Schalter aus Sicht des Admins bereits "an" ist.
  useEffect(() => {
    if (isBezirksDrohnenAdmin) {
      setValue('droneRole', 'ADMIN', { shouldDirty: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBezirksDrohnenAdmin]);

  // Wird "Zweite Feuerwehr" auf "Keine" zurückgesetzt, bleibt der zugehörige Dienstgrad clientseitig
  // sonst als verwaister Wert stehen (das bedingt gerenderte <Select> für secondaryDienstgradId wird
  // nur unsichtbar, react-hook-form löscht seinen Wert dabei nicht automatisch) - beim erneuten
  // Hinzufügen einer zweiten Feuerwehr stünde sonst überraschend noch der alte Dienstgrad vorausgewählt.
  // Die eigentliche Absicherung ist serverseitig in actions.ts (secondaryOrganizationId leer ⇒
  // secondaryDienstgradId wird beim Speichern ignoriert), dies ist nur die UX-Ergänzung dazu.
  useEffect(() => {
    if (!secondaryOrganizationId) {
      setValue('secondaryDienstgradId', '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondaryOrganizationId]);

  // Der Abschnitt "KI-Zugriff" erscheint nur, wenn der Betrachter überhaupt etwas vergeben darf; die Server Action
  // prüft canGrantMcpAccess unabhängig davon (die Oberfläche ist nur Bedienkomfort).
  const targetMcpAccess: McpAccessLevel = target?.mcpAccess ?? 'NONE';
  const canEditMcp =
    viewerIsBezirksAdmin || (viewerMcpAccess !== 'NONE' && mcpRank(targetMcpAccess) <= mcpRank(viewerMcpAccess));
  const mcpOptionAllowed = (level: McpAccessLevel) => viewerIsBezirksAdmin || mcpRank(level) <= mcpRank(viewerMcpAccess);

  function requestClose(next: boolean) {
    if (!next && isDirty && !activationLink) {
      setConfirmDiscard(true);
      return;
    }
    onOpenChange(next);
  }

  function onSubmit(values: UserInput) {
    const formData = new FormData();
    formData.set('firstName', values.firstName);
    formData.set('lastName', values.lastName);
    formData.set('email', values.email);
    formData.set('stbNr', values.stbNr ?? '');
    formData.set('phone', values.phone ?? '');
    if (values.isActive) formData.set('isActive', 'on');
    if (values.istAtemschutzgeraeteTraeger) formData.set('istAtemschutzgeraeteTraeger', 'on');
    formData.set('dienstgradId', values.dienstgradId ?? '');
    formData.set('homeOrganizationId', values.homeOrganizationId);
    formData.set('secondaryOrganizationId', values.secondaryOrganizationId ?? '');
    formData.set('secondaryDienstgradId', values.secondaryDienstgradId ?? '');
    for (const orgId of values.adminOrgIds) formData.append('adminOrgIds', orgId);
    formData.set('droneRole', values.droneRole);
    if (values.droneGroupId) formData.set('droneGroupId', values.droneGroupId);
    formData.set('a1a3LizenzAm', values.a1a3LizenzAm);
    formData.set('a2LizenzAm', values.a2LizenzAm);
    formData.set('stuetzpunktausbildungAm', values.stuetzpunktausbildungAm);
    formData.set('bos1AusbildungAm', values.bos1AusbildungAm);
    formData.set('bos2AusbildungAm', values.bos2AusbildungAm);
    if (values.isBezirksAdmin) formData.set('isBezirksAdmin', 'on');
    if (values.isBezirksDrohnenAdmin) formData.set('isBezirksDrohnenAdmin', 'on');
    // Nur senden, wenn der Abschnitt sichtbar war - sonst bleibt die Stufe auf dem Server unverändert.
    if (canEditMcp) formData.set('mcpAccess', values.mcpAccess ?? 'NONE');
    if (values.sendWelcomeEmail) formData.set('sendWelcomeEmail', 'on');

    startTransition(async () => {
      const action = mode === 'create' ? createUser : updateUser.bind(null, target!.id);
      const result = await action({}, formData);
      if (result?.error) {
        setServerError(result.error);
        toast.error(result.error);
        return;
      }
      if (result?.fieldErrors) {
        // Serverseitige Validierung (z. B. validateSecondaryOrganizationCategory) hat abgelehnt -
        // OHNE diesen Zweig fiel das Ergebnis vorher in den Erfolgsfall darunter durch, obwohl kein
        // Schreibvorgang stattfand ("false success"). Auf dieselben `errors`-Felder abbilden, die
        // <FieldError> bereits liest (formState.errors, sonst nur clientseitig über zodResolver
        // befüllt), und ohne Erfolgstoast/onSaved() abbrechen.
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages?.[0];
          if (message) {
            setError(field as keyof UserInput, { type: 'server', message });
          }
        }
        return;
      }
      if (result?.success && result?.activationLink) {
        setActivationLink(result.activationLink);
        return;
      }
      // Sonst: die Server Action hat bereits redirect('/admin/benutzer') geworfen - die Seite
      // rendert neu, Erfolg braucht hier keine weitere Behandlung.
      toast.success(mode === 'create' ? 'Benutzer angelegt.' : 'Änderungen gespeichert.');
      onSaved();
    });
  }

  async function handleSendReset() {
    if (!target) return;
    setResetPending(true);
    const result = await sendPasswordResetEmailToUser(target.id);
    setResetPending(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`Reset-Mail an ${target.email} gesendet.`);
    // 60s "Gesendet"-Sperre gegen Mehrfachversand durch wiederholtes Klicken
    // (Benutzerverwaltung-Brief.md §3) - rein clientseitig, das serverseitige 3/Stunde-Limit
    // (sendPasswordResetEmailToUser) schützt unabhängig davon vor tatsächlichem Spam.
    setResetSent(true);
    resetCooldownRef.current = setTimeout(() => setResetSent(false), RESET_COOLDOWN_MS);
  }

  async function handleResendInvite() {
    if (!target) return;
    setInvitePending(true);
    try {
      const result = await resendActivationEmailToUser(target.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Einladung an ${target.email} erneut gesendet.`);
      // Gleiche 60s-Sperre gegen Mehrfachklicks wie beim Reset-Mail-Button; das Server-Limit gilt unabhängig.
      setInviteSent(true);
      setTimeout(() => setInviteSent(false), RESET_COOLDOWN_MS);
    } finally {
      setInvitePending(false);
    }
  }

  async function handleRevokeMcp() {
    if (!target) return;
    setRevokePending(true);
    try {
      const result = await revokeMcpTokens(target.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(result.revoked ? `${result.revoked} Token gesperrt.` : 'Keine aktiven Verbindungen.');
    } catch {
      // Der Server lehnt z. B. einen Datensatz außerhalb des eigenen Verwaltungsbereichs mit einem Fehler ab.
      toast.error('Die Verbindungen konnten nicht gesperrt werden (keine Berechtigung?).');
    } finally {
      setRevokePending(false);
    }
  }

  // iCAL-Link: wird nur für den einen geöffneten Benutzer nachgeladen (nicht in den Listenzeilen).
  // Link-Zustand wird an die Benutzer-ID gebunden: nach einem Benutzerwechsel wird der Link des vorigen
  // Benutzers nie (auch nicht für einen Render) angezeigt.
  const [icalState, setIcalState] = useState<{ id: string; info: AdminIcalInfo } | undefined>(undefined);
  const [icalErrorState, setIcalErrorState] = useState<{ id: string; message: string } | undefined>(undefined);
  const [icalPending, setIcalPending] = useState(false);
  const icalTargetId = mode === 'edit' && open ? target?.id : undefined;
  const icalTargetRef = useRef<string | undefined>(undefined);
  icalTargetRef.current = icalTargetId;
  const icalInfo: AdminIcalInfo | undefined = icalState && icalState.id === icalTargetId ? icalState.info : undefined; // undefined = lädt noch
  const icalError = icalErrorState && icalErrorState.id === icalTargetId ? icalErrorState.message : null;

  useEffect(() => {
    if (!icalTargetId) return;
    let cancelled = false;
    setIcalState(undefined);
    setIcalErrorState(undefined);
    getIcalLinkForUser(icalTargetId)
      .then((result) => {
        if (cancelled) return;
        if (result.error) setIcalErrorState({ id: icalTargetId, message: result.error });
        else setIcalState({ id: icalTargetId, info: result.info ?? null });
      })
      .catch(() => {
        if (cancelled) return;
        setIcalErrorState({ id: icalTargetId, message: 'Der iCAL-Link konnte nicht geladen werden.' });
      });
    return () => {
      cancelled = true;
    };
  }, [icalTargetId]);

  async function handleRegenerateIcal() {
    if (!target) return;
    if (icalInfo && !window.confirm('Der bisherige Link funktioniert danach nicht mehr. Wirklich neu generieren?')) return;
    const requestedId = target.id;
    setIcalPending(true);
    try {
      const result = await regenerateIcalLinkForUser(requestedId);
      // Wurde währenddessen ein anderer Benutzer geöffnet, darf das Ergebnis nicht angezeigt werden.
      if (icalTargetRef.current !== requestedId) return;
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setIcalState({ id: requestedId, info: result.info ?? null });
      toast.success('Neuer iCAL-Link erzeugt.');
    } catch {
      if (icalTargetRef.current === requestedId) toast.error('Der iCAL-Link konnte nicht erneuert werden.');
    } finally {
      setIcalPending(false);
    }
  }

  async function handleDelete() {
    if (!target) return;
    setDeletePending(true);
    const result = await deleteUser(target.id, {}, new FormData());
    setDeletePending(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success('Benutzer wurde gelöscht.');
    onOpenChange(false);
    onSaved();
  }

  const resetDisabledReason = !isActive
    ? 'Zugang ist deaktiviert'
    : !email?.trim()
      ? 'Keine E-Mail-Adresse hinterlegt'
      : null;
  const resetDisabled = Boolean(resetDisabledReason) || resetPending || resetSent;

  const passwordChangedAt = target?.passwordChangedAt ? new Date(target.passwordChangedAt) : null;
  const passwordChanged = formatRelativeDate(passwordChangedAt, { fallback: 'Passwort noch nie gesetzt' });

  // lastLoginAt trägt seit der "Zuletzt aktiv"-Erweiterung (auth.config.ts) nicht mehr nur den
  // letzten Login-Zeitpunkt, sondern wird bei jeder echten Nutzung (gedrosselt) mit-aktualisiert -
  // Copy hier entsprechend "zuletzt aktiv" statt "zuletzt angemeldet".
  const lastLoginAt = target?.lastLoginAt ? new Date(target.lastLoginAt) : null;
  // Noch nie angemeldet: weder je ein Passwort gesetzt noch je aktiv gewesen (gleiche Regel wie
  // resendActivationEmailToUser serverseitig).
  const neverLoggedIn = Boolean(target) && !target?.passwordChangedAt && !target?.lastLoginAt;
  const lastLogin = formatRelativeDate(lastLoginAt, { fallback: 'noch nie aktiv' });

  return (
    <>
      <Sheet open={open} onOpenChange={requestClose}>
        <SheetContent
          className="flex h-full flex-col gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-[520px] data-[side=right]:md:max-w-[520px]"
        >
          <SheetHeader className="flex-none border-b border-line px-5 py-4">
            <SheetTitle className="text-[22px] font-bold leading-tight text-ink">
              {mode === 'create' ? 'Neuer Benutzer' : `${target?.firstName} ${target?.lastName}`}
            </SheetTitle>
            {mode === 'edit' && target && (
              <p className="text-[14px] text-ink-muted" title={lastLogin.title}>
                {target.homeOrgName} · zuletzt aktiv {lastLogin.label}
              </p>
            )}
          </SheetHeader>

          {mode === 'edit' && !activationLink && (
            <div className="flex flex-none items-center justify-between gap-3.5 border-b border-line bg-surface-sunken px-5 py-3.5">
              <div>
                <div className="text-[15px] font-semibold text-ink">Zugang aktiv</div>
                <div className="mt-0.5 text-[13px] text-ink-muted">Anmeldung und Benachrichtigungen erlaubt</div>
              </div>
              <Controller control={control} name="isActive" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
            </div>
          )}

          {activationLink ? (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
              <p className="text-sm font-medium text-success-text">
                Benutzer wurde angelegt. Da keine Willkommen-E-Mail gesendet wurde, hier der Aktivierungslink
                zum manuellen Weitergeben:
              </p>
              <div className="flex items-start gap-2">
                <p className="flex-1 break-all rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm text-ink">
                  {activationLink}
                </p>
                <CopyLinkButton text={activationLink} />
              </div>
              <p className="text-xs text-ink-faint">Der Link ist 7 Tage gültig und einmalig verwendbar.</p>
              <div className="mt-2 flex items-center gap-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    reset();
                    setActivationLink(undefined);
                    onSaved();
                  }}
                >
                  Fertig
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setActivationLink(undefined);
                    setServerError(undefined);
                  }}
                  className="text-sm font-medium text-brand hover:underline"
                >
                  Weiteren Benutzer anlegen
                </button>
              </div>
            </div>
          ) : (
            <>
              <form
                id="user-form-sheet"
                onSubmit={handleSubmit(onSubmit)}
                className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-5"
              >
                <section>
                  <SectionLabel>Person</SectionLabel>
                  <div className="flex flex-col gap-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <FieldLabel htmlFor="dienstgradId">Dienstgrad</FieldLabel>
                        <Controller
                          control={control}
                          name="dienstgradId"
                          render={({ field }) => (
                            <Select
                              value={field.value || 'NONE'}
                              onValueChange={(value) => field.onChange(value === 'NONE' ? '' : value)}
                            >
                              <SelectTrigger id="dienstgradId" className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="NONE">–</SelectItem>
                                {dienstgrade.map((d) => (
                                  <SelectItem key={d.id} value={d.id}>
                                    {d.kurzform}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                      <div>
                        <FieldLabel htmlFor="firstName">Vorname</FieldLabel>
                        <Input id="firstName" {...register('firstName')} />
                        <FieldError message={errors.firstName?.message} />
                      </div>
                      <div>
                        <FieldLabel htmlFor="lastName">Nachname</FieldLabel>
                        <Input id="lastName" {...register('lastName')} />
                        <FieldError message={errors.lastName?.message} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <FieldLabel htmlFor="phone">Telefonnummer</FieldLabel>
                        <Input id="phone" placeholder="+436601234567" {...register('phone')} />
                        <p className="mt-1 text-xs text-ink-faint">E.164-Format</p>
                        <FieldError message={errors.phone?.message} />
                      </div>
                      <div>
                        <FieldLabel htmlFor="stbNr">Standesbuchnummer</FieldLabel>
                        <Input id="stbNr" inputMode="numeric" {...register('stbNr')} />
                        <FieldError message={errors.stbNr?.message} />
                      </div>
                    </div>
                  </div>
                </section>

                <section>
                  <SectionLabel>Zugang</SectionLabel>
                  <div className="flex flex-col gap-4">
                    <div>
                      <FieldLabel htmlFor="email">E-Mail</FieldLabel>
                      <Input id="email" type="email" {...register('email')} />
                      <FieldError message={errors.email?.message} />
                    </div>

                    {mode === 'create' ? (
                      <div className="flex flex-col gap-2 rounded-lg bg-surface-sunken px-3 py-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-medium text-ink">Willkommen-E-Mail senden</span>
                          <Controller
                            control={control}
                            name="sendWelcomeEmail"
                            render={({ field }) => (
                              <Switch checked={field.value} onCheckedChange={field.onChange} />
                            )}
                          />
                        </div>
                        <p className="text-xs text-ink-faint">
                          {sendWelcomeEmail
                            ? 'Der Benutzer erhält eine E-Mail mit einem Aktivierungslink und legt sein Passwort selbst fest.'
                            : 'Es wird keine E-Mail versendet. Der Aktivierungslink wird nach dem Anlegen angezeigt.'}
                        </p>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between gap-3.5">
                          <span className="text-[13px] font-medium text-ink">Passwort</span>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={resetDisabledReason ? 0 : -1} className="inline-block">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-[42px] px-4"
                                  disabled={resetDisabled}
                                  onClick={() => setConfirmReset(true)}
                                >
                                  {resetSent ? 'Gesendet' : resetPending ? 'Sende…' : 'Reset-Mail senden'}
                                </Button>
                              </span>
                            </TooltipTrigger>
                            {resetDisabledReason && <TooltipContent>{resetDisabledReason}</TooltipContent>}
                          </Tooltip>
                        </div>
                        <p className="mt-1.5 text-xs text-ink-faint" title={passwordChanged.title}>
                          Zuletzt geändert {passwordChanged.label} · Der Link ist 24 Stunden gültig.
                        </p>
                        {neverLoggedIn && (
                          <div className="mt-4">
                            <div className="flex items-center justify-between gap-3.5">
                              <span className="text-[13px] font-medium text-ink">Einladung</span>
                              <Button
                                type="button"
                                variant="outline"
                                className="h-[42px] px-4"
                                disabled={invitePending || inviteSent || !target?.email}
                                onClick={handleResendInvite}
                              >
                                {inviteSent ? 'Gesendet' : invitePending ? 'Sende…' : 'Einladung nochmals zusenden'}
                              </Button>
                            </div>
                            <p className="mt-1.5 text-xs text-ink-faint">
                              Dieser Benutzer hat sich noch nie angemeldet. Die Willkommens-E-Mail wird mit einem neuen,
                              7 Tage gültigen Aktivierungslink erneut gesendet.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                <section>
                  <SectionLabel>Zuordnung</SectionLabel>
                  <div className="flex flex-col gap-4">
                    <div>
                      <FieldLabel htmlFor="homeOrganizationId">Heimat-Feuerwehr</FieldLabel>
                      <Controller
                        control={control}
                        name="homeOrganizationId"
                        render={({ field }) => (
                          <OrgSearchSelect
                            id="homeOrganizationId"
                            options={organizations}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Feuerwehr"
                            triggerClassName="w-full"
                          />
                        )}
                      />
                      <FieldError message={errors.homeOrganizationId?.message} />
                    </div>
                    <div>
                      <FieldLabel>Admin für</FieldLabel>
                      <Controller
                        control={control}
                        name="adminOrgIds"
                        render={({ field }) => (
                          <AdminOrgMultiSelect organizations={organizations} value={field.value} onChange={field.onChange} />
                        )}
                      />
                      <p className="mt-1 text-xs text-ink-faint">Leer lassen, wenn keine Adminrechte bestehen.</p>
                    </div>
                    <div>
                      <FieldLabel htmlFor="secondaryOrganizationId">Zweite Feuerwehr (optional)</FieldLabel>
                      <Controller
                        control={control}
                        name="secondaryOrganizationId"
                        render={({ field }) => (
                          <OrgSearchSelect
                            id="secondaryOrganizationId"
                            options={secondaryOrganizationOptions}
                            value={field.value ?? ''}
                            onChange={field.onChange}
                            placeholder="Keine"
                            allLabel="Keine"
                            allValue=""
                            triggerClassName="w-full"
                          />
                        )}
                      />
                      <p className="mt-1 text-xs text-ink-faint">
                        Muss eine andere Kategorie (Freiwillige Feuerwehr/Betriebsfeuerwehr) als die
                        Heimat-Feuerwehr haben - wird beim Speichern geprüft.
                      </p>
                      <FieldError message={errors.secondaryOrganizationId?.message} />
                    </div>
                    {secondaryOrganizationId && (
                      <div>
                        <FieldLabel htmlFor="secondaryDienstgradId">Dienstgrad (zweite Feuerwehr)</FieldLabel>
                        <Controller
                          control={control}
                          name="secondaryDienstgradId"
                          render={({ field }) => (
                            <Select
                              value={field.value || 'NONE'}
                              onValueChange={(value) => field.onChange(value === 'NONE' ? '' : value)}
                            >
                              <SelectTrigger id="secondaryDienstgradId" className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="NONE">–</SelectItem>
                                {dienstgrade.map((d) => (
                                  <SelectItem key={d.id} value={d.id}>
                                    {d.kurzform}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                    )}
                  </div>
                </section>

                {(viewerIsBezirksAdmin || viewerIsBezirksDrohnenAdmin) && (
                  <section>
                    <SectionLabel>Bezirksweite Rechte</SectionLabel>
                    <div className="rounded-lg border border-line">
                      <div className="flex items-center justify-between gap-3.5 px-3.5 py-3">
                        <div>
                          <div className="text-[15px] font-medium text-ink">Bezirksadmin</div>
                          <div className="mt-0.5 text-[13px] text-ink-muted">Voller Zugriff auf Benutzerverwaltung, E-Mail, Status, News</div>
                        </div>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span tabIndex={viewerIsBezirksAdmin ? -1 : 0} className="inline-block">
                              <Controller
                                control={control}
                                name="isBezirksAdmin"
                                render={({ field }) => (
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={!viewerIsBezirksAdmin}
                                  />
                                )}
                              />
                            </span>
                          </TooltipTrigger>
                          {!viewerIsBezirksAdmin && <TooltipContent>Nur Bezirksadmins können diesen Status vergeben</TooltipContent>}
                        </Tooltip>
                      </div>
                    </div>
                  </section>
                )}

                <section>
                  <SectionLabel>Funktionen und Ausbildung</SectionLabel>
                  <div className="rounded-lg border border-line">
                    <div className="flex items-center justify-between gap-3.5 border-b border-line px-3.5 py-3">
                      <div>
                        <div className="text-[15px] font-medium text-ink">Atemschutzgeräteträger</div>
                        <div className="mt-0.5 text-[13px] text-ink-muted">Untersuchung und Leistungstest werden geführt</div>
                      </div>
                      <Controller
                        control={control}
                        name="istAtemschutzgeraeteTraeger"
                        render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3.5 border-b border-line px-3.5 py-3">
                      <div className="text-[15px] font-medium text-ink">Drohnengruppe</div>
                      <Controller
                        control={control}
                        name="droneRole"
                        render={({ field }) => (
                          <SegmentedControl
                            aria-label="Drohnengruppe"
                            value={field.value}
                            onValueChange={field.onChange}
                            options={DRONE_ROLE_OPTIONS.map((option) => ({
                              value: option,
                              label: DRONE_ROLE_LABELS[option],
                              disabled: isBezirksDrohnenAdmin && option !== 'ADMIN',
                            }))}
                          />
                        )}
                      />
                    </div>
                    {(viewerIsBezirksAdmin || viewerIsBezirksDrohnenAdmin) && (
                      <div className="flex items-center justify-between gap-3.5 border-b border-line px-3.5 py-3">
                        <div>
                          <div className="text-[15px] font-medium text-ink">Bezirks Drohnenadmin</div>
                          <div className="mt-0.5 text-[13px] text-ink-muted">Verwaltet alle Drohnengruppen bezirksweit</div>
                        </div>
                        <Controller
                          control={control}
                          name="isBezirksDrohnenAdmin"
                          render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />}
                        />
                      </div>
                    )}
                    {droneRole === 'NONE' &&
                      target &&
                      [target.a1a3LizenzAm, target.a2LizenzAm, target.stuetzpunktausbildungAm, target.bos1AusbildungAm, target.bos2AusbildungAm].some(
                        Boolean,
                      ) && (
                        <p className="border-b border-line px-3.5 py-2.5 text-xs text-danger">
                          Beim Entfernen aus der Gruppe werden die erfassten Ausbildungsdaten gelöscht.
                        </p>
                      )}
                    {droneRole !== 'NONE' && (
                      <>
                        <div className="flex items-center justify-between gap-3.5 border-b border-line px-3.5 py-3">
                          <FieldLabel htmlFor="droneGroupId">Gruppe</FieldLabel>
                          <div className="flex-1">
                            <Controller
                              control={control}
                              name="droneGroupId"
                              render={({ field }) => (
                                <Select value={field.value || 'NONE'} onValueChange={(value) => field.onChange(value === 'NONE' ? null : value)}>
                                  <SelectTrigger id="droneGroupId" className="w-full">
                                    <SelectValue placeholder="Gruppe wählen" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="NONE" disabled>
                                      Gruppe wählen
                                    </SelectItem>
                                    {droneGroups
                                      .filter((group) => group.isActive || group.id === target?.droneGroupId)
                                      .map((group) => (
                                        <SelectItem key={group.id} value={group.id}>
                                          {group.isActive ? group.name : `${group.name} (deaktiviert)`}
                                        </SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              )}
                            />
                            <FieldError message={errors.droneGroupId?.message} />
                          </div>
                        </div>
                        <div className="px-3.5 py-3">
                          <SectionLabel>Ausbildung</SectionLabel>
                          <div className="flex flex-col gap-3">
                            <div>
                              <FieldLabel htmlFor="a1a3LizenzAm">A1/A3 Pilotenlizenz</FieldLabel>
                              <Input id="a1a3LizenzAm" type="date" {...register('a1a3LizenzAm')} />
                              <FieldError message={errors.a1a3LizenzAm?.message} />
                            </div>
                            <div>
                              <FieldLabel htmlFor="a2LizenzAm">A2 Pilotenlizenz</FieldLabel>
                              <Input
                                id="a2LizenzAm"
                                type="date"
                                disabled={!a1a3LizenzAm}
                                {...register('a2LizenzAm')}
                              />
                              <FieldError message={errors.a2LizenzAm?.message} />
                            </div>
                            <div>
                              <FieldLabel htmlFor="stuetzpunktausbildungAm">Stützpunktausbildung</FieldLabel>
                              <Input
                                id="stuetzpunktausbildungAm"
                                type="date"
                                disabled={!a2LizenzAm}
                                {...register('stuetzpunktausbildungAm')}
                              />
                              <FieldError message={errors.stuetzpunktausbildungAm?.message} />
                            </div>
                            <div>
                              <FieldLabel htmlFor="bos1AusbildungAm">BOS1 Ausbildung</FieldLabel>
                              <Input
                                id="bos1AusbildungAm"
                                type="date"
                                disabled={!stuetzpunktausbildungAm}
                                {...register('bos1AusbildungAm')}
                              />
                              <FieldError message={errors.bos1AusbildungAm?.message} />
                            </div>
                            <div>
                              <FieldLabel htmlFor="bos2AusbildungAm">BOS2 Ausbildung</FieldLabel>
                              <Input
                                id="bos2AusbildungAm"
                                type="date"
                                disabled={!bos1AusbildungAm}
                                {...register('bos2AusbildungAm')}
                              />
                              <FieldError message={errors.bos2AusbildungAm?.message} />
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </section>

                {canEditMcp && (
                  <section>
                    <SectionLabel>KI-Zugriff (MCP)</SectionLabel>
                    <div className="rounded-lg border border-line">
                      <div className="flex items-center justify-between gap-3.5 px-3.5 py-3">
                        <div>
                          <div className="text-[15px] font-medium text-ink">Claude / ChatGPT</div>
                          <div className="mt-0.5 text-[13px] text-ink-muted">
                            Zugriff über den MCP-Connector. Die Daten richten sich nach den bestehenden Rechten.
                          </div>
                        </div>
                        <Controller
                          control={control}
                          name="mcpAccess"
                          render={({ field }) => (
                            <SegmentedControl
                              aria-label="MCP-Zugriff"
                              value={field.value ?? 'NONE'}
                              onValueChange={field.onChange}
                              options={(['NONE', 'READ', 'WRITE'] as const).map((level) => ({
                                value: level,
                                label: MCP_ACCESS_LABELS[level],
                                disabled: !mcpOptionAllowed(level),
                              }))}
                            />
                          )}
                        />
                      </div>
                      {mode === 'edit' && target && (
                        <div className="flex items-center justify-between gap-3.5 border-t border-line px-3.5 py-3">
                          <div className="text-[13px] text-ink-muted">Beendet alle bestehenden Verbindungen dieses Benutzers sofort.</div>
                          <Button type="button" variant="outline" disabled={pending || revokePending} onClick={handleRevokeMcp}>
                            Verbindungen sperren
                          </Button>
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {mode === 'edit' && target && (
                  <section>
                    <SectionLabel>iCAL-Link</SectionLabel>
                    <div className="rounded-lg border border-line">
                      <div className="flex flex-col gap-2 px-3.5 py-3">
                        {icalError ? (
                          <p className="text-[13px] text-danger">{icalError}</p>
                        ) : icalInfo === undefined ? (
                          <p className="text-[13px] text-ink-muted">Lädt…</p>
                        ) : icalInfo ? (
                          <>
                            <div className="flex items-start gap-2">
                              <p className="flex-1 break-all rounded-md border border-line bg-surface-sunken px-3 py-2 text-[13px] text-ink">
                                {icalInfo.https}
                              </p>
                              <CopyLinkButton text={icalInfo.https} />
                            </div>
                            {icalInfo.createdAt && (
                              <p className="text-[13px] text-ink-muted">
                                Erstellt am {new Date(icalInfo.createdAt).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-[13px] text-ink-muted">Dieses Mitglied hat noch keinen persönlichen iCAL-Link.</p>
                        )}
                        <p className="text-[13px] text-ink-muted">
                          Bei Austritt den Zugang <strong>deaktivieren</strong> (nicht löschen): Der Link liefert dann einen
                          leeren Kalender und die Kalender-App räumt ihre Einträge selbst weg. Bei „Benutzer löschen" ist der
                          Link sofort ungültig, die Kalender-App behält aber ihre bisherigen Einträge.
                        </p>
                        <div>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={icalPending || icalInfo === undefined || Boolean(icalError)}
                            onClick={handleRegenerateIcal}
                          >
                            {icalInfo === null ? 'Link erzeugen' : 'Neu generieren'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {serverError && <p className="text-sm text-danger">{serverError}</p>}
              </form>

              <SheetFooter className="flex-none flex-row items-center justify-between border-t border-line px-5 py-4">
                {mode === 'edit' ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="text-sm font-medium text-danger hover:underline"
                  >
                    Benutzer löschen
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2.5">
                  <Button type="button" variant="ghost" onClick={() => requestClose(false)}>
                    Abbrechen
                  </Button>
                  <Button type="submit" form="user-form-sheet" disabled={pending}>
                    {pending && (
                      <svg
                        viewBox="0 0 24 24"
                        width="14"
                        height="14"
                        fill="none"
                        className="animate-spin"
                        aria-hidden
                      >
                        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
                        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                    )}
                    {pending ? 'Speichern…' : mode === 'create' ? 'Benutzer anlegen' : 'Änderungen speichern'}
                  </Button>
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>
              Du hast ungespeicherte Änderungen. Wenn du jetzt schließt, gehen sie verloren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Weiter bearbeiten</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false);
                onOpenChange(false);
              }}
            >
              Verwerfen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Passwort-Reset senden?</AlertDialogTitle>
            <AlertDialogDescription>
              Passwort-Reset an {target?.email} senden? Der Benutzer erhält einen Link, der 24 Stunden gültig ist.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReset(false);
                handleSendReset();
              }}
            >
              Senden
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Benutzer endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Diese Aktion kann nicht rückgängig gemacht werden. Falls der Benutzer bereits Termine,
              Drohnenflüge oder News angelegt hat, schlägt das Löschen fehl - dann stattdessen deaktivieren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction disabled={deletePending} onClick={handleDelete}>
              Endgültig löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
