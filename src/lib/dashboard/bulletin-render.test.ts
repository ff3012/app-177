import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { renderBulletinDoc } from './bulletin-render';

const html = (doc: unknown, classNames = {}) => renderToStaticMarkup(createElement(Fragment, null, ...renderBulletinDoc(doc, classNames)));
const text = (value: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });

describe('renderBulletinDoc', () => {
  it('rendert Überschrift, Absatz, Fett/Kursiv und Aufzählung', () => {
    const out = html({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 3 }, content: [text('Titel')] },
        { type: 'paragraph', content: [text('a '), text('b', [{ type: 'bold' }]), text('c', [{ type: 'italic' }])] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Punkt')] }] }] },
      ],
    });
    expect(out).toBe('<h3>Titel</h3><p>a <strong>b</strong><em>c</em></p><ul><li>Punkt</li></ul>');
  });

  it('übernimmt Klassen aus classNames', () => {
    const out = html({ type: 'doc', content: [{ type: 'paragraph', content: [text('x')] }] }, { p: 'abc' });
    expect(out).toBe('<p class="abc">x</p>');
  });

  it('überspringt leere Absätze', () => {
    const out = html({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [text('x')] }] });
    expect(out).toBe('<p>x</p>');
  });

  it('gibt nie Script, Bild oder Link aus - Text wird escaped', () => {
    const out = html({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('<script>alert(1)</script>', [{ type: 'link', attrs: { href: 'javascript:x' } }])] },
        { type: 'image', attrs: { src: 'x' } },
        { type: 'script', content: [text('boom')] },
      ],
    });
    expect(out).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<a ');
    expect(out).not.toContain('style=');
  });

  it('liefert für kein doc nichts', () => {
    expect(renderBulletinDoc(null)).toEqual([]);
    expect(renderBulletinDoc({ type: 'paragraph' })).toEqual([]);
  });
});
