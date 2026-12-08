import { describe, expect, it } from 'vitest';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty, parseBulletinDoc } from './bulletin-doc';

const text = (value: string, marks?: { type: string }[]) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });
const doc = (...content: unknown[]) => ({ type: 'doc', content });

describe('parseBulletinDoc', () => {
  it('akzeptiert Absatz, Überschrift 3, Aufzählung (auch verschachtelt), Fett und Kursiv', () => {
    const input = doc(
      { type: 'heading', attrs: { level: 3 }, content: [text('Titel')] },
      { type: 'paragraph', content: [text('Normal '), text('fett', [{ type: 'bold' }]), text('kursiv', [{ type: 'italic' }])] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [text('Punkt')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Unterpunkt')] }] }] }],
          },
        ],
      },
      { type: 'paragraph' },
    );
    const result = parseBulletinDoc(input);
    expect(result.ok).toBe(true);
  });

  it.each([
    ['Überschrift Ebene 1', doc({ type: 'heading', attrs: { level: 1 }, content: [text('x')] })],
    ['Bild', doc({ type: 'image', attrs: { src: 'x' } })],
    ['Codeblock', doc({ type: 'codeBlock', content: [text('x')] })],
    ['Zitat', doc({ type: 'blockquote', content: [{ type: 'paragraph' }] })],
    ['nummerierte Liste', doc({ type: 'orderedList', content: [] })],
    ['Link-Mark', doc({ type: 'paragraph', content: [text('x', [{ type: 'link' }])] })],
    ['Unterstreichen-Mark', doc({ type: 'paragraph', content: [text('x', [{ type: 'underline' }])] })],
    ['harter Umbruch', doc({ type: 'paragraph', content: [{ type: 'hardBreak' }] })],
    ['kein doc als Wurzel', { type: 'paragraph' }],
    ['kein Objekt', 'text'],
    ['leeres doc', { type: 'doc', content: [] }],
    ['leerer Textknoten', doc({ type: 'paragraph', content: [text('')] })],
    [
      'Listenpunkt beginnt mit einer Liste statt einem Absatz',
      doc({
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('x')] }] }] }],
          },
        ],
      }),
    ],
    ['Listenpunkt ohne Inhalt', doc({ type: 'bulletList', content: [{ type: 'listItem', content: [] }] })],
  ])('lehnt ab: %s', (_label, input) => {
    expect(parseBulletinDoc(input).ok).toBe(false);
  });

  it('entfernt unbekannte Attribute statt sie zu speichern', () => {
    const result = parseBulletinDoc(doc({ type: 'paragraph', attrs: { onclick: 'x' }, content: [text('a')] }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(JSON.stringify(result.doc)).not.toContain('onclick');
  });

  it('lehnt ein zu großes Dokument ab', () => {
    const huge = doc({ type: 'paragraph', content: [text('a'.repeat(30_000))] });
    expect(parseBulletinDoc(huge).ok).toBe(false);
  });
});

describe('Zählung', () => {
  it('zählt nur Text, ohne Formatierung und ohne Blocktrenner', () => {
    const input = doc(
      { type: 'heading', attrs: { level: 3 }, content: [text('abc')] },
      { type: 'paragraph', content: [text('de'), text('fg', [{ type: 'bold' }])] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('hi')] }] }] },
    );
    expect(countBulletinChars(input)).toBe(9);
  });

  it('zählt Emojis als ein Zeichen', () => {
    expect(countBulletinChars(doc({ type: 'paragraph', content: [text('a🚒')] }))).toBe(2);
  });

  it('isBulletinEmpty: kein Text oder nur Leerraum', () => {
    expect(isBulletinEmpty(doc({ type: 'paragraph' }))).toBe(true);
    expect(isBulletinEmpty(doc({ type: 'paragraph', content: [text('   ')] }))).toBe(true);
    expect(isBulletinEmpty(doc({ type: 'paragraph', content: [text(' x ')] }))).toBe(false);
  });

  it('Grenze ist 600', () => {
    expect(BULLETIN_MAX_CHARS).toBe(600);
  });
});
