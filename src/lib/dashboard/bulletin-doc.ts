import { z } from 'zod';

/** Höchstzahl Zeichen (Text ohne Formatierung), Spec 2026-12-08 §3.2. */
export const BULLETIN_MAX_CHARS = 600;
/** Schutz gegen absurd große/tiefe Dokumente, bevor zod rekursiv darüber läuft. */
const BULLETIN_MAX_JSON_LENGTH = 20_000;

const markSchema = z.object({ type: z.enum(['bold', 'italic']) });
const textSchema = z.object({ type: z.literal('text'), text: z.string().min(1), marks: z.array(markSchema).optional() });
const paragraphSchema = z.object({ type: z.literal('paragraph'), content: z.array(textSchema).optional() });
const headingSchema = z.object({
  type: z.literal('heading'),
  attrs: z.object({ level: z.literal(3) }),
  content: z.array(textSchema).optional(),
});

type ParagraphNode = z.infer<typeof paragraphSchema>;
interface ListItemNode {
  type: 'listItem';
  // Tiptap-Schema "paragraph block*": zuerst ein Absatz, danach Absätze oder (verschachtelte) Listen.
  content: [ParagraphNode, ...Array<ParagraphNode | BulletListNode>];
}
interface BulletListNode {
  type: 'bulletList';
  content: ListItemNode[];
}

const bulletListSchema: z.ZodType<BulletListNode> = z.lazy(() =>
  z.object({ type: z.literal('bulletList'), content: z.array(listItemSchema).min(1) }),
);
const listItemSchema: z.ZodType<ListItemNode> = z.lazy(() =>
  z.object({
    type: z.literal('listItem'),
    content: z.tuple([paragraphSchema]).rest(z.union([paragraphSchema, bulletListSchema])),
  }),
);

// zod entfernt unbekannte Schlüssel (kein .strict()): das gespeicherte Dokument enthält nur Erlaubtes.
const bulletinDocSchema = z.object({
  type: z.literal('doc'),
  content: z.array(z.union([paragraphSchema, headingSchema, bulletListSchema])).min(1),
});

export type BulletinDoc = z.infer<typeof bulletinDocSchema>;

export function parseBulletinDoc(input: unknown): { ok: true; doc: BulletinDoc } | { ok: false; error: string } {
  let size = 0;
  try {
    size = JSON.stringify(input)?.length ?? 0;
  } catch {
    return { ok: false, error: 'Ungültiger Inhalt.' };
  }
  if (size > BULLETIN_MAX_JSON_LENGTH) return { ok: false, error: 'Der Inhalt ist zu groß.' };
  const parsed = bulletinDocSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Ungültiger Inhalt: nur Text, Überschrift, Fett, Kursiv und Aufzählung sind erlaubt.' };
  return { ok: true, doc: parsed.data };
}

interface WalkNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

function collectText(node: unknown, out: string[]): void {
  if (node === null || typeof node !== 'object') return;
  const { type, text, content } = node as WalkNode;
  if (type === 'text' && typeof text === 'string') out.push(text);
  if (Array.isArray(content)) content.forEach((child) => collectText(child, out));
}

function allText(doc: unknown): string {
  const parts: string[] = [];
  collectText(doc, parts);
  return parts.join('');
}

/** Zeichen aller Textknoten (ohne Formatierung/Trenner); von Editor und Server gemeinsam genutzt. */
export function countBulletinChars(doc: unknown): number {
  return [...allText(doc)].length;
}

export function isBulletinEmpty(doc: unknown): boolean {
  return allText(doc).trim() === '';
}
