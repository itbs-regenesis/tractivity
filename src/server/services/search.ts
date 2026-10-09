/** ILIKE pattern for "contains", with the LIKE wildcards in the user's text made literal. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}
