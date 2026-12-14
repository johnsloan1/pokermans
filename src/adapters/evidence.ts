/** Compare quotes loosely: case, spacing, curly quotes, dashes and end punctuation don't matter. */
export function normEvidence(s: string): string {
  return s.toLowerCase().replace(/[\u2018\u2019\u201b`]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ').trim().replace(/^[\s"'(]+|[\s"'.,;:!?)]+$/g, '');
}
