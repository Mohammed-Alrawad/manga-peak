<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * The large dictionary: one row for one meaning, in five languages, with several ways to say it. Every pair of
 * languages gets a table of its own, made when it is needed for the first time.
 *
 * What is found comes as ['text' => the translation, 'asks' => whether it is a question, 'ar' => its Arabic].
 */
final class Dictionary
{
    /** A whole line or expression. A strict search leaves misread ones out. */
    public static function line(string $text, string $from, string $to, bool $strict = false): ?array
    {
        [$shelf, $rows] = self::shelf('lines', $from, $to);
        $row = $rows[$shelf->get($text) ?? ($strict ? null : $shelf->near($text, self::misread(...))) ?? -1] ?? null;
        return $row && self::fits($row, $text, $from) ? $row : null;
    }

    /** A single word or the name of a thing. */
    public static function word(string $text, string $from, string $to): ?array
    {
        return self::find($text, 'words', $from, $to);
    }

    /** A drawn sound. Outside of the bubbles words like "turn" and "smile" are sounds as well. */
    public static function sound(string $text, string $from, string $to, bool $outside = false): ?array
    {
        return self::find($text, 'sounds', $from, $to, $outside);
    }

    /** A line around a name, which Forms::NAME stands for: "Where is ꀀ?". */
    public static function around(string $text, string $from, string $to): ?array
    {
        return self::find($text, 'names', $from, $to);
    }

    /**
     * A word in front of a line, with the rest: "But I can't" is ['row' => but, 'rest' => "I can't"]. Without a comma after
     * it the word may belong to what follows ("So good", 네 잘못이야), so then both must be long enough to be told apart.
     */
    public static function lead(string $text, string $from, string $to): ?array
    {
        static $leads = [];
        $leads[$from] ??= self::leads($from);
        $s = trim($text);
        foreach ($leads[$from] as [$word, $row]) {
            $length = mb_strlen($word);
            if (!isset($row[$to]) || mb_strtolower(mb_substr($s, 0, $length)) !== mb_strtolower($word)) {
                continue;
            }
            preg_match('/^([\s,،、，…]*)(.*)$/suD', mb_substr($s, $length), $m);
            [, $gap, $rest] = $m;
            if (!preg_match('/[\p{L}\p{N}]/u', $rest) || Text::key($rest) === Text::key($word)) {
                continue; // 뭐, 뭐?! says one thing twice
            }
            $apart = in_array($from, ['en', 'ar', 'ko'], true) ? $gap !== '' && str_contains(Text::bare($rest), ' ') : mb_strlen(Text::key($rest)) > 2;
            if (preg_match('/[^\s]/u', $gap) || ($length > 1 && $apart)) {
                return ['row' => $row, 'rest' => $rest];
            }
        }
        return null;
    }

    /** Every wrong word must look like the right one and be no word itself: "I am not a pirate" is another line than "I am a pirate". */
    public static function misread(string $text, string $line): bool
    {
        $known = Data::kept('known', static function (): array {
            $all = [];
            foreach (['lines', 'words'] as $group) {
                foreach (self::rows($group) as $row) {
                    foreach (explode(' ', Text::bare($row['cells'][0] . ' ' . ($row['ar'] ?? ''))) as $word) {
                        $all[$word] = true;
                    }
                }
            }
            return $all;
        });
        [$said, $meant] = [explode(' ', Text::bare($text)), explode(' ', Text::bare($line))];
        if (count($said) !== count($meant)) {
            return false;
        }
        foreach ($said as $i => $word) {
            $same = $word === $meant[$i] || (mb_strlen($word) > 3 && Text::similar($word, $meant[$i]) >= 0.7
                && !isset($known[$word]) && !Words::phrase($word, Text::script($word) ?: 'en'));
            if (!$same) {
                return false;
            }
        }
        return true;
    }

    /** How many meanings each list holds. */
    public static function count(): array
    {
        return Data::kept('count', static fn (): array => array_combine($groups = ['lines', 'words', 'sounds', 'names'], array_map(static fn (string $group): int => count(self::rows($group)), $groups)));
    }

    /** Japanese, Korean and Chinese leave out who does something: 帰る is "I am leaving", 帰る？ "are you leaving?". */
    private static function fits(array $row, string $text, string $from): bool
    {
        return $row['asks'] || !Shelf::asking($text) || in_array($from, ['en', 'ar'], true) || $row['ar'] === ''
            || (count(explode(' ', $row['ar'])) < 3 && !preg_match('/^(?:س?أ\p{L}|ل[انم] أ|أنا|نحن|سن)|(?:^| )(?:لدي|لست|\p{L}+ني|رأسي|بطني|قلبي|يداي)(?= |$)/uD', $row['ar']));
    }

    private static function find(string $text, string $group, string $from, string $to, bool $outside = false): ?array
    {
        [$shelf, $rows] = self::shelf($group, $from, $to, $outside);
        return $rows[$shelf->get($text) ?? -1] ?? null;
    }

    /** @return array{0: Shelf, 1: array<int, array>} the lines of a list for a pair of languages, and the rows they lead to */
    private static function shelf(string $group, string $from, string $to, bool $outside = false): array
    {
        static $shelves = [];
        $name = "$group $from $to" . ($outside ? ' outside' : '');
        if (!isset($shelves[$name])) {
            $kept = Data::kept($name, static fn (): array => self::fill($group, $from, $to, $outside));
            $shelves[$name] = [new Shelf($from, $group, $kept['maps'], $kept['long']), $kept['rows']];
        }
        return $shelves[$name];
    }

    private static function fill(string $group, string $from, string $to, bool $outside): array
    {
        $shelf = new Shelf($from, $group);
        $column = array_search($from, Text::LANGS, true);
        $rows = [];
        foreach (self::rows($group) as $i => $row) {
            [$free, $more] = explode(';', ($row['cells'][$column] ?? '') . ';');
            $ways = preg_split('/\|/', "$free|" . ($outside ? $more : ''), -1, PREG_SPLIT_NO_EMPTY);
            if (!isset($row[$to]) || !$ways) {
                continue;
            }
            $rows[$i] = ['text' => $row[$to], 'asks' => $row['asks'], 'ar' => $row['ar'] ?? ''];
            foreach ($ways as $way) {
                $shelf->add($group === 'names' ? str_replace('*', Forms::NAME, $way) : $way, $i, $row['asks'] ? '?' : (preg_match('/[!！]$/uD', $way) ? '!' : ''));
            }
        }
        return ['rows' => $rows] + $shelf->contents();
    }

    /** @return list<array{0: string, 1: array}> the words that stand in front of a line, the longest first */
    private static function leads(string $from): array
    {
        $all = [];
        foreach (self::rows('leads') as $row) {
            foreach (preg_split('/\|/', $row['cells'][array_search($from, Text::LANGS, true)], -1, PREG_SPLIT_NO_EMPTY) as $word) {
                $all[] = [$word, $row];
            }
        }
        usort($all, static fn (array $a, array $b): int => mb_strlen($b[0]) <=> mb_strlen($a[0]));
        return $all;
    }

    /** @return list<array> the rows of a list, each with its cells, the first way to say it in every language, and whether it is a question */
    private static function rows(string $group): array
    {
        static $rows = [];
        if (isset($rows[$group])) {
            return $rows[$group];
        }
        $five = array_map(static function (array $cells): array {
            $row = ['cells' => $cells, 'asks' => str_ends_with($cells[0], '?')];
            foreach (Text::LANGS as $i => $lang) {
                $ways = preg_split('/[|;]/', $cells[$i] ?? '', -1, PREG_SPLIT_NO_EMPTY);
                if ($ways) {
                    $row[$lang] = $ways[0];
                }
            }
            return $row;
        }, Data::entries(Data::list($group), '/\n/'));
        // The lists with only English and Arabic are mostly in small letters and have no "?".
        $pairs = static fn (string $list): array => array_map(static fn (array $cells): array => [
            'cells' => $cells,
            'asks' => str_ends_with($cells[0], '?') || (Shelf::asks($cells[0], 'en') && Shelf::asks($cells[1], 'ar')),
            'en' => preg_replace('/\bi\b/', 'I', $cells[0]),
            'ar' => $cells[1],
        ], Data::entries(Data::list('pairs', $list), '/\n/'));

        return $rows[$group] = match ($group) {
            // A line of the pairs says exactly one thing, while a row stands for several that mean about the same. So these come first.
            'lines' => [...$pairs('sayings'), ...$pairs('lines'), ...$five],
            'sounds' => [...$pairs('sounds'), ...$five],
            // Their words were made for sentences ("him": «له»). For a word alone in its bubble the rows are better.
            'words' => [...$five, ...$pairs('words')],
            default => $five,
        };
    }
}
