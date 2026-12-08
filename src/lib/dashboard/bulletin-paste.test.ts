import { describe, expect, it } from 'vitest';
import { normalizePastedHtml } from './bulletin-paste';

describe('normalizePastedHtml', () => {
  it('macht aus jeder Überschriftenebene eine h3 ohne Attribute', () => {
    expect(normalizePastedHtml('<h1 class="x" style="color:red">Titel</h1><h5>Neben</h5>')).toBe('<h3>Titel</h3><h3>Neben</h3>');
  });

  it('entfernt script- und style-Blöcke samt Inhalt', () => {
    expect(normalizePastedHtml('<style>p{color:red}</style><p>a</p><script>alert(1)</script>')).toBe('<p>a</p>');
  });

  it('lässt normalen Text unverändert', () => {
    expect(normalizePastedHtml('<p>Hallo <strong>Welt</strong></p>')).toBe('<p>Hallo <strong>Welt</strong></p>');
  });
});
