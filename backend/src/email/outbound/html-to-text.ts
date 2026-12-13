const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
  '&#x3d;': '=',
  '&#x60;': '`',
  '&nbsp;': ' ',
};

/** Plain-text alternative: strips tags and decodes HTML entities (Handlebars escapes `=` in URLs). */
export function htmlToText(html: string): string {
  return html
    .replace(/<\/(p|div|li|blockquote|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (e) => ENTITIES[e.toLowerCase()] ?? e)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
