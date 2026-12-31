<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * The names of characters, and how the reader wants them written in Arabic: [src, source, target].
 *
 * A translation uses them in three ways: the AI is told the names in its lines, a bubble with nothing but a name
 * ("Kaito-san!") or a known line around one ("Where is Kaito?") needs no engine, and the engines on the device get
 * help, because they spell names by ear and take some Japanese ones for words ("Kaito" becomes a paper kite).
 */
final class Names
{
    /** The languages a name can be in. The other side is always Arabic. */
    public const FROM = ['en', 'ja', 'ko', 'zh'];

    private const LETTER = '[\p{L}\p{N}]';
    // What stands between a name and the title behind it, and what may follow the title. A Korean one may carry a particle: 카이토 형은.
    private const GAP = ['en' => '-', 'ja' => '[・\s]?', 'ko' => '\s?', 'zh' => ''];
    private const REST = ['en' => '(?!' . self::LETTER . ')', 'ja' => '', 'ko' => '(?=[은는이가을를의에도만랑께와과한하]|[^가-힣]|$)', 'zh' => ''];

    /** @var array<string, list<array{source: string, target: string, form: string, whole: string, first: string, small: bool}>> the longest first */
    private array $all = [];
    /** @var array<string, array<string, string>> language, key of a name, its Arabic */
    private array $exact = [];
    /** @var array<string, string> key of the Arabic, the name in Latin letters */
    private array $latin = [];

    /** @param list<array{src: string, source: string, target: string}> $list */
    public function __construct(array $list)
    {
        usort($list, static fn (array $a, array $b): int => mb_strlen($b['source']) <=> mb_strlen($a['source']));
        foreach ($list as ['src' => $lang, 'source' => $source, 'target' => $target]) {
            $form = self::edges(str_replace(' ', '\s+', preg_quote($source, '/')), $source, $lang);
            $this->all[$lang][] = [
                'source' => $source,
                'target' => $target,
                'form' => "/$form/iu",
                'whole' => '/' . self::titled($form, $lang) . '/iuD',
                'first' => explode(' ', mb_strtolower($source))[0],
                'small' => !preg_match('/\p{Lu}/u', $source),
            ];
            $this->exact[$lang][Text::key($source)] = $target;
            if ($lang === 'en') {
                $this->latin[Text::key($target)] = $source;
            }
        }
    }

    /**
     * The names in these lines as [original, Arabic], for the AI.
     *
     * @param list<string> $lines
     * @return list<array{0: string, 1: string}>
     */
    public function pairs(array $lines, string $from): array
    {
        $found = [];
        foreach ($lines as $line) {
            foreach ($this->in($line, $from) as $name) {
                $found[$name['source']] = [$name['source'], $name['target']];
            }
        }
        return array_slice(array_values($found), 0, 60);
    }

    /** The Arabic of a text that is nothing but a name, also with a title: "Mr. Garon", カイトさん. */
    public function person(string $text, string $from): string
    {
        return $this->known($text, $from, false);
    }

    /** The same, and the Arabic of a known line around the one name in it: "Where is Kaito?" */
    public function known(string $text, string $from, bool $lines = true): string
    {
        $alone = $this->exact[$from][Text::key($text)] ?? '';
        $names = $alone === '' ? $this->in($text, $from) : [];
        if (count($names) !== 1 || !preg_match($names[0]['whole'], $text, $m, PREG_UNMATCHED_AS_NULL)) {
            return $alone;
        }
        $titles = self::titles($from);
        $front = isset($m[1]) ? $titles['front'][mb_strtolower($m[1])] ?? '*' : '*';
        $behind = isset($m[2]) ? $titles['behind'][mb_strtolower($m[2])] ?? '*' : '*';
        $arabic = str_replace('*', str_replace('*', $names[0]['target'], $behind), $front);
        if (Text::key($m[0]) === Text::key($text)) {
            return $arabic;
        }
        $row = $lines ? Dictionary::around(self::once($m[0], Forms::NAME, $text), $from, 'ar') : null;
        return $row ? str_replace(['ل*', '*'], [str_starts_with($arabic, 'ال') ? 'لل' . mb_substr($arabic, 2) : "ل$arabic", $arabic], $row['ar']) : '';
    }

    /** The line with its names in Latin letters, for engines that would translate them. */
    public function latin(string $text, string $from): string
    {
        foreach (in_array($from, ['ja', 'ko', 'zh'], true) ? $this->in($text, $from) : [] as $r) {
            $name = $this->inLatin($r);
            if ($name !== '') {
                $text = preg_replace_callback($r['form'], static fn (): string => $name, $text);
            }
        }
        return $text;
    }

    /**
     * The names in a line in Latin letters. How an engine writes one of them by itself tells where it is in the
     * answer of that engine.
     *
     * @return list<string>
     */
    public function toAsk(string $text, string $from): array
    {
        return array_values(array_filter(array_map(fn (array $r): string => $from === 'en' ? $r['source'] : ($this->latin[Text::key($r['target'])] ?? Spelling::write($r['source'], 'en')), $this->in($text, $from)),
            static fn (string $name): bool => $from !== 'en' || !NameParts::everyday($name)));
    }

    /**
     * The answer of an engine with the names as they stand in the list.
     *
     * @param array<string, string> $alone how this engine writes the names by themselves
     */
    public function fix(string $text, string $said, string $from, array $alone = []): string
    {
        $quoted = preg_match('/[(\[«"“「『（]/u', $said) === 1; // then marks around a name may be meant
        foreach ($this->in($said, $from) as $r) {
            $text = $this->fixOne($text, $r, $from, $quoted, $alone);
        }
        return $text;
    }

    private function fixOne(string $text, array $r, string $from, bool $quoted, array $alone): string
    {
        [$letter, $target] = [self::LETTER, $r['target']];
        $want = preg_quote($target, '/');
        $there = "/(?<!$letter)[وفبلك]?$want(?!$letter)/u";
        // Engines trained on subtitles put names in brackets, and "and" stands alone before Latin letters.
        $tidy = static function (string $s) use ($want, $letter, $quoted): string {
            $s = $quoted ? $s : preg_replace("/[(\\[«\"]\\s*($want)\\s*[)\\]»\"]/u", '$1', $s);
            return preg_replace("/(?<!$letter)([وفبلك])\\s*(?:ـ\\s*)?($want)(?!$letter)/u", '$1$2', $s);
        };
        $text = $tidy($text);
        if (preg_match($there, $text)) {
            return $text;
        }
        $name = $from === 'en' ? $r['source'] : ($this->latin[Text::key($target)] ?? Spelling::write($r['source'], 'en'));
        if ($from === 'en' && NameParts::everyday($name)) {
            return $text;
        }
        $other = Text::bare($alone[$name] ?? '');
        if (str_contains($other, ' ')) { // several words, as this engine writes it: "جين وو" for Jin-Woo
            $text = preg_replace_callback("/(?<!$letter)([وفبلك]?)" . str_replace(' ', '[\s-]+', preg_quote($other, '/')) . "(?!$letter)/u", static fn (array $m): string => $m[1] . $target, $text, 1);
        }
        $done = preg_match($there, $text) === 1;
        // Brackets go with the name, unless they hold more than the name.
        $swap = static function (string $is, string $to) use (&$done, $quoted): string {
            $done = true;
            $open = preg_match('/^[(\[«"]/u', $is, $m) ? $m[0] : '';
            $close = preg_match('/[)\]»"]$/uD', $is, $m) ? $m[0] : '';
            return ($close === '' || $quoted ? $open : '') . $to . ($open === '' || $quoted ? $close : '');
        };
        if (!$done) {
            [$key, $flat, $loose] = [Text::key($name), NameParts::flat($other), NameParts::loose($target)];
            $same = static function (string $word) use ($key, $flat, $loose, $target): bool {
                $said = NameParts::flat($word);
                if (Text::key($word) === $key || (mb_strlen($said) > 2 && $said === $flat)) {
                    return true;
                }
                $sound = NameParts::loose($word);
                return mb_strlen($said) > 3 && !str_contains($target, ' ')
                    && ($sound === $loose || (str_starts_with($loose, $sound) && mb_strlen($loose) - mb_strlen($sound) === 1));
            };
            $text = preg_replace_callback('/[(\[«"]?(?<!\p{L})([وفبلك]?)(\p{L}+(?:-\p{L}+)*)(?!\p{L})[)\]»"]?/u', static function (array $m) use (&$done, $same, $swap, $target): string {
                [$is, $lead, $rest] = $m;
                // The letter in front may be "and" or "to", or belong to the name.
                return match (true) {
                    $done => $is,
                    $same($lead . $rest) => $swap($is, $target),
                    $same($rest) => $swap($is, $lead . $target),
                    default => $is,
                };
            }, $text);
        }
        if (!$done && !$quoted) { // a word in brackets that the original has not is what this engine takes for a name: "(سونا)" for Sora
            $text = preg_replace_callback('/[(\[«"]\s*(\p{L}+)\s*[)\]»"]/u', static function (array $m) use (&$done, $swap, $target): string {
                return !$done && Text::similar(NameParts::loose($m[1]), NameParts::loose($target)) >= 0.5 ? $swap($m[0], $target) : $m[0];
            }, $text);
        }
        return $tidy($text);
    }

    /** @return list<array> the names in a line, the longest first, none inside another */
    private function in(string $said, string $from): array
    {
        $small = $from === 'en' && preg_match('/\p{Ll}{2}/u', $said); // in a line with small letters a name has a capital one, unless the list has none either
        $low = mb_strtolower($said);
        $found = [];
        foreach ($this->all[$from] ?? [] as $r) {
            if (!str_contains($low, $r['first']) || !preg_match_all($r['form'], $said, $m)) {
                continue;
            }
            $hits = array_filter($m[0], static fn (string $is): bool => !$small || $r['small'] || preg_match('/^\p{Lu}/u', $is));
            foreach ($hits as $is) {
                $said = self::once($is, str_repeat(' ', mb_strlen($is)), $said);
            }
            if ($hits) {
                $found[] = $r;
            }
        }
        return $found;
    }

    private function inLatin(array $name): string
    {
        return $this->latin[Text::key($name['target'])] ?? (preg_match(Text::HAN, $name['source']) ? '' : Spelling::write($name['source'], 'en'));
    }

    private static function once(string $find, string $put, string $text): string
    {
        $at = strpos($text, $find);
        return $at === false ? $text : substr_replace($text, $put, $at, strlen($find));
    }

    /** Where a name begins and ends in each script. Korean hangs its particles on a name, Japanese goes on in other letters. */
    private static function edges(string $form, string $name, string $lang): string
    {
        return match (true) {
            $lang === 'en' => '(?<!' . self::LETTER . ")$form(?!" . self::LETTER . ')',
            $lang === 'ko' => "(?<![가-힣])$form",
            $lang === 'ja' && preg_match('/^[\x{30A1}-\x{30FA}ー]/u', $name) === 1 => "(?<![\\x{30A1}-\\x{30FA}ー])$form(?![\\x{30A1}-\\x{30FA}ー])",
            $lang === 'ja' && preg_match('/^[\x{3041}-\x{3096}]+$/uD', $name) === 1 => "(?<![\\x{3041}-\\x{3096}])$form(?=さん|くん|ちゃん|さま|[^\\p{L}]|$)",
            default => $form,
        };
    }

    /** A form that takes in the title before or behind a name, as its first and second group. */
    private static function titled(string $form, string $lang): string
    {
        $any = static fn (array $titles): string => $titles ? implode('|', array_map(static fn (string $s): string => preg_quote($s, '/'), array_keys($titles))) : '(?!)';
        $titles = self::titles($lang);
        $letter = self::LETTER;
        return ($lang === 'en' ? "(?:(?<!$letter)the\\s+)?" : '') . "(?:(?<!$letter)({$any($titles['front'])})\\.?\\s+)?$form(?:" . self::GAP[$lang] . "({$any($titles['behind'])})" . self::REST[$lang] . ')?';
    }

    /** @return array{front: array<string, string>, behind: array<string, string>} what people put at a name, the longest first: "mr" is «السيد *» */
    private static function titles(string $lang): array
    {
        static $made = [];
        if (!isset($made[$lang])) {
            foreach (['front', 'behind'] as $side) {
                $all = Data::swaps(Data::list('titles', $side, $lang));
                uksort($all, static fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
                $made[$lang][$side] = $all;
            }
        }
        return $made[$lang];
    }
}
