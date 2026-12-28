// The database rejects objectionable language (025_word_filter.sql) and marks the
// error with this hint. Its message is written for users; other errors aren't.
export function writeErrorMessage(error: any, fallback: string): string {
  return error?.hint === 'objectionable_content' ? error.message : fallback;
}
