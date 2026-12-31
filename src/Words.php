<?php

declare(strict_types=1);

namespace MangaPeak;

use Normalizer;

/**
 * Small dictionaries from all five languages to Arabic and English. They know drawn sounds and short
 * everyday words, which translation engines get wrong ("ドサッ", "わ！"), and the labels on a title page.
 */
final class Words
{
    // Japanese particles and endings. Alone they mean nothing, so a word-by-word line leaves them out.
    private const GRAMMAR = '/^(?:ございます|でしょう|でした|ました|ません|ください|だった|だろう|という|ている|ていた|です|ます|った|って|した|して|する|から|まで|より|けど|のに|ので|たら|れば|なら|だけ|そう|よう|かな|[はがをにのでともへやかねよなんわだてたるいくうっし])+$/uD';

    /** A word that makes sense by itself or in a sentence, as [Arabic, English]. */
    public static function phrase(string $text, string $from): ?array
    {
        return self::find('words', $text, $from);
    }

    /** Like phrase(), but only what can fill a bubble: "wait", not "until". */
    public static function saying(string $text, string $from): ?array
    {
        return self::find('sayings', $text, $from);
    }

    public static function sound(string $text, string $from): ?array
    {
        $all = self::table('sounds', $from);
        foreach (self::roots($text, $from) as $root) {
            if (isset($all[$root])) {
                return $all[$root];
            }
        }
        return null;
    }

    /** Every word and sound of a language, for the reader in the browser: a known word is more likely to be what stands there. */
    public static function known(string $lang): array
    {
        return array_map(static fn (string $kind): array => array_map('strval', array_keys(self::table($kind, $lang))), ['words' => 'words', 'sounds' => 'sounds']);
    }

    /** Whether a line looks like a drawn sound rather than speech. */
    public static function isSound(string $text, string $from): bool
    {
        $word = str_replace(' ', '', Text::bare($text));
        if ($word === '' || mb_strlen($word) > 9 || self::phrase($text, $from)) {
            return false;
        }
        if ($from !== 'ja') {
            return self::sound($text, $from) !== null;
        }
        return preg_match('/^[\x{3041}-\x{3096}\x{30A1}-\x{30FA}ー]+$/uD', $word) === 1
            && (self::sound($text, $from) || preg_match('/[っッー]$/uD', $word) || preg_match('/^(.{1,3})\1+$/uD', Text::hiragana($word)));
    }

    /**
     * Splits a line of credits ("原作：… 作画：…") into what each label means and the name after it.
     * "第3話 出会い" is chapter 3 and its title. Null for all other lines.
     *
     * @return list<array{ar: string, en: string, rest: string, title?: bool}>|null
     */
    public static function labels(string $text, string $from): ?array
    {
        $s = trim(Normalizer::normalize($text, Normalizer::FORM_KC) ?: '');
        $n = $volume = null;
        $title = '';
        if (preg_match('/^[第제]\s*([0-9]{1,4})\s*(?:([话話章回화장])|[巻卷권])[\s:・–-]*(.*)$/usD', $s, $m)) {
            [, $n, $chapter, $title] = $m;
            $volume = $chapter === '';
        } elseif (preg_match('/^(?:chapter|ch\.|الفصل|(volume|vol\.|المجلد))\s*([0-9]{1,4})(?:$|[\s:.–-]+(.*)$)/iusD', $s, $m)) {
            [$n, $volume, $title] = [$m[2], $m[1] !== '', $m[3] ?? ''];
        }
        if ($n !== null) {
            return [['ar' => ($volume ? 'المجلد ' : 'الفصل ') . $n, 'en' => ($volume ? 'Volume ' : 'Chapter ') . $n, 'rest' => $title, 'title' => true]];
        }

        [$labels, $form] = self::splitter($from);
        $pair = static fn (string $label): array => ['ar' => $labels[$label][0], 'en' => $labels[$label][1]];
        if (isset($labels[mb_strtolower($s)])) {
            return [$pair(mb_strtolower($s)) + ['rest' => '']];
        }
        if (!preg_match_all($form, $s, $hits, PREG_SET_ORDER | PREG_OFFSET_CAPTURE) || $hits[0][0][1] !== 0) {
            return null;
        }
        $out = [];
        foreach ($hits as $i => $hit) {
            $start = $hit[0][1] + strlen($hit[0][0]);
            $end = $hits[$i + 1][0][1] ?? strlen($s);
            $label = ($hit[1][0] ?? '') !== '' ? $hit[1][0] : $hit[2][0];
            $out[] = $pair(mb_strtolower($label)) + ['rest' => trim(substr($s, $start, $end - $start))];
        }
        return $out;
    }

    /**
     * Last resort without an engine: up to three words, one by one, or '' when any of them is unknown.
     * Half a sentence would only mislead, and a longer line makes no sense word by word.
     */
    public static function gloss(string $text, string $from, string $to): string
    {
        $side = ['ar' => 0, 'en' => 1][$to] ?? null;
        if ($side === null || $from === $to) {
            return '';
        }
        $all = self::table('words', $from);
        $found = in_array($from, ['en', 'ko', 'ar'], true) ? self::spaced($text, $from, $all) : self::unspaced($text, $all);
        if ($found === null) {
            return '';
        }
        $out = array_filter(array_map(static fn (array $word): string => mb_strtolower($word[$side]), $found), static fn (string $word): bool => $word !== '');
        return count($out) < 4 ? implode(' ', $out) : '';
    }

    /** @return list<array>|null the words of a line with spaces, null when one is unknown */
    private static function spaced(string $text, string $from, array $all): ?array
    {
        $plain = preg_replace(["/\\bcan't\\b/", "/\\bwon't\\b/", "/n't\\b/", "/'(?:s|m|re|ve|ll|d)\\b/"], ['can not', 'will not', ' not', ''], Text::bare($text));
        $out = [];
        foreach (preg_split('/ /', $plain, -1, PREG_SPLIT_NO_EMPTY) as $w) {
            $word = $all[$w] ?? null;
            if (!$word && $from === 'ar') { // carries "and" and "the" at the front
                $word = $all[preg_replace('/^[وف]?ال/u', '', $w)] ?? $all[preg_replace('/^[وف]/u', '', $w)] ?? null;
            }
            for ($n = mb_strlen($w) - 1; !$word && $from === 'ko' && $n > 0; $n--) { // carries its particle at the end
                $word = $all[mb_substr($w, 0, $n)] ?? null;
            }
            if (!$word) {
                return null;
            }
            $out[] = $word;
        }
        return $out;
    }

    /** @return list<array>|null the same for Japanese and Chinese, which have no spaces */
    private static function unspaced(string $text, array $all): ?array
    {
        $s = mb_str_split(str_replace(' ', '', Text::bare($text)));
        $out = [];
        $rest = '';
        $grammar = static fn (string $rest): bool => str_replace('ー', '', $rest) === '' || preg_match(self::GRAMMAR, $rest) === 1;
        for ($i = 0; $i < count($s);) {
            $n = min(8, count($s) - $i);
            while ($n > 0 && !isset($all[implode('', array_slice($s, $i, $n))])) {
                $n--;
            }
            $piece = implode('', array_slice($s, $i, $n));
            if ($piece === '是' && count($s) > 1) {
                $i++; // "yes" alone, only "is" inside a line
            } elseif ($n > 1 || preg_match(Text::HAN, $s[$i])) {
                if (!$grammar($rest) || $n === 0) {
                    return null;
                }
                $rest = '';
                $out[] = $all[$piece];
                $i += $n;
            } else {
                $rest .= $s[$i++];
            }
        }
        return $grammar($rest) ? $out : null;
    }

    private static function find(string $kind, string $text, string $from): ?array
    {
        $key = Text::bare($text);
        $all = self::table($kind, $from);
        return $key === '' ? null : $all[$key] ?? $all[str_replace(' ', '', $key)] ?? null;
    }

    /**
     * Ways to write a sound, from the exact one to its root: うわぁぁぁ is うわあ, うわ. ドサッ is どさ.
     *
     * @return list<string>
     */
    private static function roots(string $text, string $from): array
    {
        $word = str_replace(' ', '', Text::bare($text));
        if ($from === 'en') {
            return [$word, preg_replace('/(.)\1{2,}/u', '$1$1', $word), preg_replace('/(.)\1+/u', '$1', $word)];
        }
        if ($from !== 'ja') {
            return [$word, preg_replace('/(.)\1{2,}/u', '$1$1', $word)];
        }
        $vowel = static function (string $c): string {
            foreach (Forms::ENDING as $i => $row) {
                if (str_contains($row, $c)) {
                    return Forms::VOWELS[$i];
                }
            }
            return '';
        };
        // A long mark stands for the vowel before it.
        $long = preg_replace_callback('/(.)ー+/u', static fn (array $m): string => $m[1] . $vowel($m[1]), Forms::small(Text::hiragana($word)));
        $calm = preg_replace('/([あいうえお])\1{2,}/u', '$1$1', preg_replace('/っ+$/uD', '', $long));
        $short = preg_replace_callback('/(.)([あいうえお])\2*$/uD', static fn (array $m): string => $vowel($m[1]) === $m[2] ? $m[1] : $m[0], $calm);
        $short = preg_replace('/っ+$/uD', '', $short);
        $once = preg_replace('/([あいうえお])\1+$/uD', '$1', $calm);
        $half = preg_match('/^(.+)\1$/uD', $short, $m) ? $m[1] : $short;
        return array_values(array_filter(array_unique([$long, $calm, $once, $short, $half]), static fn (string $s): bool => $s !== ''));
    }

    /** @return array{0: array<string, array>, 1: string} the labels of a language, and the expression that finds them */
    private static function splitter(string $from): array
    {
        static $made = [];
        if (!isset($made[$from])) {
            $labels = [];
            foreach (Data::entries(Data::list('labels', in_array($from, ['ja', 'zh'], true) ? 'east' : $from)) as [$word, $arabic, $english]) {
                $labels[$word] = [$arabic, $english];
            }
            $all = array_map('strval', array_keys($labels));
            usort($all, static fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
            // Everyday words ("picture", "comic") are labels only in front of a colon or slash, or alone.
            $sure = in_array($from, ['en', 'ar'], true) ? [] : array_filter($all, static fn (string $w): bool => !preg_match('/^(?:.|漫画|그림|만화)$/uD', $w));
            $made[$from] = [$labels, '/(' . implode('|', $all) . ')\s*[:\/]\s*|' . ($sure ? '(?:^|\s)(' . implode('|', $sure) . ')(?:\s+|$)' : '($^)') . '/iuD'];
        }
        return $made[$from];
    }

    /** @return array<string, array{0: string, 1: string}> one of the lists: words, sayings or sounds */
    private static function table(string $kind, string $from): array
    {
        return Data::kept('basics', static function (): array {
            $read = static function (string ...$texts): array {
                $all = [];
                foreach ($texts as $text) {
                    foreach (Data::entries($text) as $row) {
                        if (count($row) === 3) {
                            $all[$row[0]] = [$row[1], $row[2]];
                        }
                    }
                }
                return $all;
            };
            $made = [];
            foreach (['ja', 'ko', 'zh', 'en'] as $lang) {
                $made['sounds'][$lang] = $read(Data::list('basics', 'sounds', $lang));
                $made['sayings'][$lang] = $read(Data::list('basics', 'sayings', $lang));
                $made['words'][$lang] = $read(Data::list('basics', 'sayings', $lang), Data::list('basics', 'words', $lang));
            }
            foreach (['words' => ['words', 'sayings'], 'sayings' => ['sayings'], 'sounds' => ['sounds']] as $kind => $groups) {
                $more = [];
                foreach ($groups as $group) {
                    foreach (Data::entries(Data::list('pairs', $group), '/\n/') as [$english, $arabic]) {
                        $key = Text::bare($english);
                        $more[$kind === 'sounds' ? str_replace(' ', '', $key) : $key] = [$arabic, $english];
                    }
                }
                // Arabic pages use the same lists, read from the other side.
                $made[$kind]['ar'] = array_replace(self::flip($made[$kind]['en'], $made[$kind]['ja']), self::flip($more));
                $made[$kind]['en'] = array_replace($made[$kind]['en'], $more);
            }
            return $made;
        })[$kind][$from];
    }

    /** @return array<string, array> the same words by their Arabic. Of two with the same Arabic the first one counts. */
    private static function flip(array ...$tables): array
    {
        $all = [];
        foreach ($tables as $table) {
            foreach ($table as $word) {
                if ($word[0] !== '' && $word[1] !== '') {
                    $all[Text::bare($word[0])] ??= $word;
                }
            }
        }
        return $all;
    }
}
