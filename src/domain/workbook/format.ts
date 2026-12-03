/**
 * Excel number-format helpers (pure).
 */

/** True for Excel date formats such as "mm/dd/yyyy" or "d-mmm-yy" (ignoring quoted text) */
export function isDateFormat(format: string | undefined): boolean {
  if (!format) return false;
  const bare = format
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return /[dy]/i.test(bare) || /m{3,}/i.test(bare) || /(^|[^h:])mm?[/\-.]/i.test(bare);
}
