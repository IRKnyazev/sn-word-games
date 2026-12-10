/**
 * Made-up five-letter "words" for word-list tests ("aaaaa", "aaaab"…, from
 * the letters a–g). Not the NYT's list.
 */
export function inventedWords(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n; i++) {
    let s = '';
    for (let k = 0, v = i; k < 5; k++, v = Math.floor(v / 7)) {
      s = String.fromCharCode(97 + (v % 7)) + s;
    }
    out.push(s);
  }
  return out;
}
