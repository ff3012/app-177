'use client';

import { useEffect, useState, useTransition } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty } from '@/lib/dashboard/bulletin-doc';
import { normalizePastedHtml } from '@/lib/dashboard/bulletin-paste';
import { saveBulletinBoard } from './actions';

interface BulletinBoardEditorProps {
  organizationId: string;
  initialDoc: unknown | null;
  updatedLabel: string | null;
}

function ToolbarButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-semibold ${
        active ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card hover:bg-white'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Editor für das Schwarze Brett. Erlaubt sind nur Fett, Kursiv, Überschrift (h3), Aufzählung und Absatz - alles
 * andere ist abgeschaltet, passend zum serverseitigen Schema (lib/dashboard/bulletin-doc.ts). Gespeichert wird nur
 * per Button (kein Autosave: die Anzeige ist öffentlich und soll keine halbfertigen Sätze zeigen).
 */
export function BulletinBoardEditor({ organizationId, initialDoc, updatedLabel }: BulletinBoardEditorProps) {
  const [baseline, setBaseline] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const editor = useEditor({
    immediatelyRender: false,
    // Der Zähler und die aktiven Toolbar-Zustände werden bei jeder Änderung neu gelesen.
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        hardBreak: false,
        horizontalRule: false,
        link: false,
        orderedList: false,
        strike: false,
        underline: false,
      }),
    ],
    content: (initialDoc ?? undefined) as Record<string, unknown> | undefined,
    editorProps: {
      attributes: { class: 'bulletin-editor', 'aria-label': 'Text des Schwarzen Bretts', role: 'textbox', 'aria-multiline': 'true' },
      transformPastedHTML: normalizePastedHtml,
    },
    onCreate: ({ editor: created }) => setBaseline(JSON.stringify(created.getJSON())),
  });

  const json = editor ? editor.getJSON() : null;
  const chars = json ? countBulletinChars(json) : 0;
  const overLimit = chars > BULLETIN_MAX_CHARS;
  const dirty = json !== null && baseline !== null && JSON.stringify(json) !== baseline;

  // Beim Verlassen/Neuladen des Tabs mit ungespeicherten Änderungen nachfragen (Navigation innerhalb der App
  // wird dadurch nicht abgefangen - sie verwirft ungespeicherte Änderungen).
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // sentEditorJson = Editor-Stand zum Zeitpunkt des Absendens (VOR dem await festgehalten): Tippen während der
  // Anfrage bleibt dadurch "ungespeichert". onSuccess läuft nur nach Bestätigung durch den Server.
  function persist(doc: unknown | null, sentEditorJson: string, successMessage: string, onSuccess?: () => void) {
    startTransition(async () => {
      try {
        const result = await saveBulletinBoard(organizationId, doc);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        if (onSuccess) onSuccess();
        else setBaseline(sentEditorJson);
        toast.success(successMessage);
      } catch {
        toast.error('Änderung konnte nicht gespeichert werden.');
      }
    });
  }

  function save() {
    if (!editor || overLimit) return;
    // Ein Dokument ohne Text wird als "Brett leeren" gespeichert.
    const current = editor.getJSON();
    persist(isBulletinEmpty(current) ? null : current, JSON.stringify(current), 'Schwarzes Brett gespeichert.');
  }

  function clear() {
    if (!editor) return;
    if (!window.confirm('Das Schwarze Brett wirklich leeren? Der Text wird gelöscht.')) return;
    // Der Editor wird erst nach Bestätigung durch den Server geleert (bei einem Fehler bleibt der Text stehen).
    persist(null, '', 'Schwarzes Brett geleert.', () => {
      editor.commands.clearContent();
      setBaseline(JSON.stringify(editor.getJSON()));
    });
  }

  return (
    <div className="rounded-lg bg-surface-sunken p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ToolbarButton label="Fett" active={editor?.isActive('bold') ?? false} onClick={() => editor?.chain().focus().toggleBold().run()}>
          B
        </ToolbarButton>
        <ToolbarButton label="Kursiv" active={editor?.isActive('italic') ?? false} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <span className="italic">I</span>
        </ToolbarButton>
        <ToolbarButton
          label="Überschrift"
          active={editor?.isActive('heading', { level: 3 }) ?? false}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H
        </ToolbarButton>
        <ToolbarButton label="Aufzählung" active={editor?.isActive('bulletList') ?? false} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          •≡
        </ToolbarButton>
        <span className="ml-1 text-xs text-ink-faint">Nur Fett, Kursiv, Überschrift und Aufzählung.</span>
        <span className={`ml-auto text-xs font-medium ${overLimit ? 'text-danger' : 'text-ink-faint'}`} aria-live="polite">
          {chars} / {BULLETIN_MAX_CHARS}
        </span>
      </div>

      <div className="rounded-lg border border-line bg-white focus-within:ring-2 focus-within:ring-ring">
        <EditorContent editor={editor} />
      </div>

      <p className="mt-2 text-xs text-ink-faint">
        Wird öffentlich im Feuerwehrhaus angezeigt, keine Telefonnummern oder Gesundheitsdaten eintragen.
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-faint">
          {updatedLabel ? `${updatedLabel} · ` : ''}Was nicht ins Feld passt, wird auf dem Dashboard abgeschnitten.
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={clear} disabled={pending || !editor}>
            Leeren
          </Button>
          <Button type="button" onClick={save} disabled={pending || !editor || overLimit || !dirty}>
            {pending ? 'Speichern…' : 'Speichern'}
          </Button>
        </div>
      </div>
    </div>
  );
}
