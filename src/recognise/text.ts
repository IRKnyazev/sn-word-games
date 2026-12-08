/** What the recogniser answered, as text. */

/** recognizeElements usually answers a string; log anything else as JSON. */
export function recognisedText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'text' in value) {
    return String((value as {text: unknown}).text ?? '');
  }
  return value === null || value === undefined ? '' : JSON.stringify(value);
}
