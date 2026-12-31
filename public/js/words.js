/*
 * words.js: tells languages apart by their letters, and knows whether a line is a word or a drawn sound.
 *
 * The lists themselves are on the server (data/, src/Words.php). The reader only has to know which words there are:
 * of two readings of a line the one that is a word is more likely to be what stands there.
 */
(function (MP) {
  'use strict';

  const KANA = /[\u3041-\u3096\u30A1-\u30FA]/;
  const HANGUL = /[\uAC00-\uD7A3]/;
  const HAN = /[\u3400-\u9FFF々]/;
  const LATIN = /[A-Za-z\u00C0-\u024F]/;
  const ARABIC = /[\u0621-\u064A\u0671-\u06D3]/;
  const ALL = ['ja', 'ko', 'zh', 'en', 'ar'];

  const known = {}; // language → { words, sounds }, both as sets
  /** Brings the lists for pages in a language, or in any. Without them the reader works on, a little less sure. */
  async function load(src) {
    await Promise.all((src === 'any' ? ALL : [src]).filter((lang) => !known[lang]).map(async (lang) => {
      try {
        const { words, sounds } = await (await fetch(`api.php?words=${lang}`)).json();
        known[lang] = { words: new Set(words), sounds: new Set(sounds) };
      } catch (e) { console.warn('[MangaPeak] word list:', e.message); }
    }));
  }
  const has = (kind, lang, key) => !!known[lang] && known[lang][kind].has(key);

  /** Language of a piece of text, judged by its letters. `hint` decides for text in Han characters only. */
  function script(text, hint) {
    if (HANGUL.test(text)) return 'ko';
    if (KANA.test(text)) return 'ja';
    if (HAN.test(text)) return hint === 'ja' ? 'ja' : 'zh';
    if (ARABIC.test(text)) return 'ar';
    return LATIN.test(text) ? 'en' : '';
  }

  const hiragana = (s) => s.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  /** Only the letters, in one form. Arabic loses its vowel marks, and every alef looks the same. The same as Text::bare() in PHP. */
  const bare = (s) => String(s || '').replace(/[‘’`´]/g, "'").normalize('NFKC').toLowerCase().replace(/[\u0640\u064B-\u0652\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}ー']+/gu, ' ').trim();

  /** Ways to write a sound, from the exact one to its root: うわぁぁぁ → うわあ, うわ. ドサッ → どさ. */
  function roots(text, from) {
    const word = bare(text).replace(/ /g, '');
    if (from === 'en') return [word, word.replace(/(.)\1{2,}/g, '$1$1'), word.replace(/(.)\1+/g, '$1')];
    if (from !== 'ja') return [word, word.replace(/(.)\1{2,}/gu, '$1$1')];
    const big = hiragana(word).replace(/[ぁぃぅぇぉ]/g, (c) => ({ ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お' }[c]));
    const vowel = (c) => ['あかがさざただなはばぱまやらわゃ', 'いきぎしじちにひびぴみり', 'うくぐすずつぬふぶぷむゆるゅ', 'えけげせぜてでねへべぺめれ', 'おこごそぞとどのほぼぽもよろょ'].findIndex((row) => row.includes(c));
    // A long mark stands for the vowel before it.
    const long = big.replace(/(.)ー+/g, (_, c) => c + ('あいうえお'[vowel(c)] || ''));
    const calm = long.replace(/っ+$/, '').replace(/([あいうえお])\1{2,}/g, '$1$1');
    const short = calm.replace(/(.)([あいうえお])\2*$/, (all, c, v) => ('あいうえお'[vowel(c)] === v ? c : all)).replace(/っ+$/, '');
    const once = calm.replace(/([あいうえお])\1+$/, '$1');
    const half = short.length % 2 === 0 && short.slice(0, short.length / 2) === short.slice(short.length / 2) ? short.slice(short.length / 2) : short;
    return [long, calm, once, short, half];
  }

  /** Whether a line is a word of the list, or a sound of it. */
  const phrase = (text, from) => { const key = bare(text); return !!key && (has('words', from, key) || has('words', from, key.replace(/ /g, ''))); };
  const sound = (text, from) => roots(text, from).some((root) => root && has('sounds', from, root));

  /** Whether a line looks like a drawn sound rather than speech. */
  function isSound(text, from) {
    const word = bare(text).replace(/ /g, '');
    if (!word || word.length > 9 || phrase(text, from)) return false;
    if (from !== 'ja') return sound(text, from);
    if (!/^[\u3041-\u3096\u30A1-\u30FAー]+$/.test(word)) return false;
    return sound(text, from) || /[っッー]$/.test(word) || /^(.{1,3})\1+$/.test(hiragana(word));
  }

  MP.words = { load, script, phrase, sound, isSound, HAN, KANA, ARABIC };
})((window.MP = window.MP || {}));
