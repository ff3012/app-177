/**
 * Vorbereitung für eingefügtes HTML (Word/Web): Überschriften werden zu h3, script/style fallen weg. Alles
 * Weitere (Links, Bilder, Tabellen, Farben) verwirft der Tiptap-Schema-Parser ohnehin, weil die Erweiterungen
 * dafür im Editor abgeschaltet sind.
 */
export function normalizePastedHtml(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6]\b[^>]*>/gi, '<h3>')
    .replace(/<\/h[1-6]>/gi, '</h3>');
}
