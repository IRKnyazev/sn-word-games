import {
  chunkName,
  findWordList,
  MIN_WORDS,
  scriptUrls,
  tryOrder,
} from '../../src/nyt/wordlist';
import {inventedWords} from '../helpers/words';

// Invented words and pages: nothing here comes from the NYT's files.

const A = 'https://www.nytimes.com/games-assets/v2';

describe('the Wordle page', () => {
  it("lists only scripts from the NYT's games folder, in page order, once each", () => {
    const html = [
      `<script src="${A}/vendor/tracker.js"></script>`,
      `<script defer src="${A}/111.aaaa.js"></script>`,
      `<script src='/games-assets/v2/222.bbbb.js'></script>`,
      `<script src="https://cdn.example.com/games-assets/v2/333.js"></script>`,
      `<script src="http://www.nytimes.com/games-assets/v2/444.js"></script>`,
      `<script src="${A}/111.aaaa.js"></script>`,
      `<script>var inline = 1;</script>`,
      `<script src="${A}/wordle.cccc.js"></script>`,
      `<script src="${A}/555.dddd.js?v=2"></script>`,
      `<script src="${A}/666.js?x=<b>"></script>`,
    ].join('\n');
    expect(scriptUrls(html)).toEqual([
      `${A}/111.aaaa.js`,
      `${A}/222.bbbb.js`,
      `${A}/wordle.cccc.js`,
      `${A}/555.dddd.js?v=2`,
    ]);
  });

  it('names a script by its chunk', () => {
    expect(chunkName(`${A}/6000.0123abcd.js`)).toBe('6000');
    expect(chunkName(`${A}/wordle.0123abcd.js`)).toBe('wordle');
  });

  it('tries the chunk from last time first, then from the end of the page', () => {
    const urls = ['1', '2', '3', '4'].map(n => `${A}/${n}.x.js`);
    expect(tryOrder(urls).map(chunkName)).toEqual(['4', '3', '2', '1']);
    expect(tryOrder(urls, '2').map(chunkName)).toEqual(['2', '4', '3', '1']);
    expect(tryOrder(urls, '4').map(chunkName)).toEqual(['4', '3', '2', '1']);
    expect(tryOrder(urls, 'gone').map(chunkName)).toEqual(['4', '3', '2', '1']);
  });
});

describe('finding the word list in a script', () => {
  const words = inventedWords(MIN_WORDS + 5);
  const quoted = (ws: readonly string[], q = '"') =>
    `[${ws.map(w => `${q}${w}${q}`).join(',')}]`;

  it('finds the long array of five-letter words among other code', () => {
    const js = [
      'var a=["x","y"],b=[1,2,3];',
      `const s=${quoted(['aback', 'abase'])};`,
      `const l=${quoted(words)};`,
      'function f(e){return e[0]}',
    ].join('');
    expect(findWordList(js)).toEqual(words);
  });

  it('takes spaces and single quotes', () => {
    const js = `x = [ ${words.map(w => `'${w}'`).join(' , ')} ];`;
    expect(findWordList(js)).toEqual(words);
  });

  it('refuses an array with anything but five-letter lower-case words', () => {
    for (const odd of ['"ABCDE"', '"abcd"', '"abcdef"', '5', '"ab de"']) {
      const js = `[${words
        .slice(0, 6000)
        .map(w => `"${w}"`)
        .join(',')},${odd},${words
        .slice(6000)
        .map(w => `"${w}"`)
        .join(',')}]`;
      expect(findWordList(js)).toBeNull();
    }
  });

  it('wants at least the minimum, without repeats', () => {
    expect(findWordList(quoted(words.slice(0, MIN_WORDS - 1)))).toBeNull();
    const repeated = [...words.slice(0, MIN_WORDS - 1), words[0]];
    expect(findWordList(quoted(repeated))).toBeNull();
    expect(findWordList(quoted(words.slice(0, 3)), 3)).toEqual(
      words.slice(0, 3),
    );
  });

  it('takes the longest such array', () => {
    const short = words.slice(0, MIN_WORDS);
    const js = `a=${quoted(short)};b=${quoted(words)};`;
    expect(findWordList(js)).toHaveLength(words.length);
  });

  it('finds nothing in a script without one', () => {
    expect(findWordList('')).toBeNull();
    expect(findWordList('[[[[')).toBeNull();
    expect(findWordList('["abcde"')).toBeNull();
  });
});
