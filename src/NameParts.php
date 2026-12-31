<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * Makes rows for the list of names. In a bubble people are called by one part of their name, so every part gets a
 * row of its own when its Arabic can be told by the sound: "Roronoa Zoro" and «رورونوا زورو» are two rows.
 */
final class NameParts
{
    // Foreign sounds are written with one Arabic letter here and another there: جارون and غارون, كايتو and كايطو.
    private const SAME = ['غ' => 'ك', 'ق' => 'ك', 'ج' => 'ك', 'ط' => 'ت', 'ص' => 'س', 'ث' => 'س', 'ض' => 'د', 'ذ' => 'ز', 'ظ' => 'ز', 'ڤ' => 'ف', 'پ' => 'ب'];

    /** A row of the list in its proper shape, or null when something about it is not right. */
    public static function row(string $src, string $source, string $target): ?array
    {
        [$source, $target] = array_map(static fn (string $s): string => trim(preg_replace('/\s+/u', ' ', Text::plain($s, 200))), [$source, $target]);
        return in_array($src, Names::FROM, true) && Text::key($source) !== '' && Text::key($target) !== '' ? ['src' => $src, 'source' => $source, 'target' => $target] : null;
    }

    public static function flat(string $text): string
    {
        return str_replace(['ة', ' '], ['ه', ''], Text::bare($text));
    }

    /** One letter for all that sound alike. */
    public static function loose(string $text): string
    {
        return strtr(self::flat($text), self::SAME);
    }

    /** A name in Latin letters written with Arabic ones: a proposal, for want of a better source. */
    public static function byEar(string $name): string
    {
        $s = preg_replace(
            ["/'/", '/ck/', '/ght\b/', '/ey\b/', '/ei|ii/', '/aa/', '/uu/', '/i(?=y[aou])/', '/([aou])h(?![aeiou])/'],
            ['', 'k', 't', 'i', 'i', 'a', 'u', '', '$1'],
            Text::bare($name),
        );
        return trim(implode(' ', array_map(static fn (string $word): string => Spelling::write($word, 'ar'), explode(' ', $s))));
    }

    /** How much an Arabic word sounds like a Latin one, 0 to 1. */
    public static function alike(string $latin, string $arabic): float
    {
        return max(array_map(static fn (string $s): float => Text::similar(self::loose($s), self::loose($arabic)), [self::byEar($latin), Spelling::write($latin, 'ar')]));
    }

    /** Whether a name is an everyday word as well. In capital letters nobody can tell which of them is meant. */
    public static function everyday(string $word): bool
    {
        static $common = null;
        $common ??= array_flip(preg_split('/\s+/', trim(Data::list('titles', 'common'))));
        return mb_strlen($word) < 3 || isset($common[Text::bare($word)]) || Words::phrase($word, 'en') !== null;
    }

    /**
     * The rows for one person.
     *
     * @param list<string> $latin the parts of the name in Latin letters: ["Zoro", "Roronoa"]
     * @param string $native the name in the letters of its own language, or ''
     * @return list<array{src: string, source: string, target: string}>
     */
    public static function rows(array $latin, string $native, string $lang, string $target): array
    {
        $arabic = preg_split('/\s+/u', trim(Text::plain($target, 200)), -1, PREG_SPLIT_NO_EMPTY);
        if (!$arabic) {
            return [];
        }
        $whole = implode(' ', $arabic);
        $parts = array_slice(array_values(array_filter(array_map('trim', $latin), static fn (string $s): bool => $s !== '')), 0, 4);
        $to = self::share($parts, array_slice($arabic, 0, 7));
        if (count($parts) === 1) {
            $to[0] = $to[0] ?: $whole;
        } elseif (count($arabic) === 2 && count($parts) === 2 && count(array_filter($to)) === 1) { // the one that is left, unless it is another word altogether
            $i = array_search('', $to, true);
            $left = array_values(array_filter($arabic, static fn (string $w): bool => $w !== $to[1 - $i]))[0] ?? '';
            if ($left !== '' && self::alike($parts[$i], $left) >= 0.25) {
                $to[$i] = $left;
            }
        }

        $out = [];
        foreach ($parts as $i => $source) {
            if ($to[$i] !== '' && (count($parts) === 1 || !self::everyday($source))) {
                $out[] = ['en', $source, $to[$i]];
            }
        }
        $main = array_filter($parts, static fn (string $s): bool => mb_strlen(Text::key($s)) > 1); // without the "D." in the middle
        if ($parts && count($out) < max(1, count($main))) {
            $out[] = ['en', implode(' ', $parts), $whole];
            if (array_filter($to)) { // both orders of a name are in use. "Shadow Step" sounds like no name.
                $out[] = ['en', implode(' ', array_reverse($parts)), $whole];
            }
        }
        if ($native !== '' && in_array($lang, ['ja', 'ko', 'zh'], true)) {
            $out = [...$out, ...self::own($native, $lang, $parts, $to, $whole)];
        }
        return self::single(array_map(static fn (array $r): ?array => self::row(...$r), $out));
    }

    /** Rows without those that say nothing. Of two with the same original the first one counts. */
    public static function single(array $rows): array
    {
        $all = [];
        foreach (array_filter($rows) as $row) {
            $all[$row['src'] . ' ' . Text::key($row['source'])] ??= $row;
        }
        return array_values($all);
    }

    /**
     * Which words of the Arabic belong to which part of the name: ["Doflamingo", "Donquixote"] and
     * «دون كيهوتي دوفلامنجو» give ["دوفلامنجو", "دون كيهوتي"]. A part that nothing sounds like stays ''.
     *
     * @return list<string>
     */
    private static function share(array $parts, array $arabic): array
    {
        $rates = [];
        foreach ($parts as $i => $part) {
            for ($from = 0; $from < count($arabic); $from++) {
                for ($n = 1; $n <= min(3, count($arabic) - $from); $n++) {
                    $rate = self::alike($part, implode(' ', array_slice($arabic, $from, $n)));
                    if ($rate >= 0.45) {
                        $rates[$i][] = [$from, $n, $rate + $n * 0.1]; // leave no word out without need
                    }
                }
            }
        }
        $best = [0.0, array_fill(0, count($parts), '')];
        $next = static function (int $i, int $used, array $out, float $sum) use (&$next, &$best, $rates, $parts, $arabic): void {
            if ($i === count($parts)) {
                if ($sum > $best[0] + 1e-9) {
                    $best = [$sum, $out];
                }
                return;
            }
            $next($i + 1, $used, [...$out, ''], $sum);
            foreach ($rates[$i] ?? [] as [$from, $n, $rate]) {
                $bits = ((1 << $n) - 1) << $from;
                if (!($used & $bits)) {
                    $next($i + 1, $used | $bits, [...$out, implode(' ', array_slice($arabic, $from, $n))], $sum + $rate);
                }
            }
        };
        $next(0, 0, [], 0.0);
        return $best[1];
    }

    /** The rows in the letters of the name's own language: うちはサスケ is うちは and サスケ. */
    private static function own(string $native, string $lang, array $parts, array $to, string $whole): array
    {
        [$own, $family] = self::cut($native, $lang);
        $at = count($own) > 1 ? self::match($own, $parts, $to) : [];
        if (count($own) === 2 && count($parts) === 2) {
            $known = $at[0] !== null ? 0 : ($at[1] !== null ? 1 : null);
            if ($known !== null) {
                $at[1 - $known] ??= 1 - $at[$known];
            } elseif ($family) {
                $at = [1, 0];
            }
        }
        $out = [];
        foreach ($own as $i => $source) {
            $arabic = isset($at[$i]) ? $to[$at[$i]] : '';
            if ($arabic !== '' && mb_strlen($source) > 1) {
                $out[] = [$lang, $source, $arabic];
            }
        }
        if (count($out) < max(2, count(array_filter($own, static fn (string $s): bool => mb_strlen($s) > 1)))) {
            $out[] = [$lang, $native, count($own) === 1 && count($parts) === 1 ? $to[0] : $whole];
        }
        return $out;
    }

    /** The parts of a name in its own letters, and whether the family name is known to stand first: うちはサスケ, 성진우. */
    private static function cut(string $native, string $lang): array
    {
        $parts = preg_split('/[\s・･·=＝‐-]+/u', $native, -1, PREG_SPLIT_NO_EMPTY);
        if (count($parts) > 1) {
            return [$parts, $lang === 'ko' && count($parts) === 2];
        }
        $two = ['ja' => '/^([\x{3400}-\x{9FFF}々ヶ]+|[\x{3041}-\x{3096}]+)([\x{30A1}-\x{30FA}ー]{2,})$/uD', 'ko' => '/^([가-힣])([가-힣]{2})$/uD'][$lang] ?? null;
        return $two && preg_match($two, $native, $m) ? [[$m[1], $m[2]], true] : [$parts, false];
    }

    /** @return list<int|null> for each part in its own letters the part in Latin letters that sounds the same, the best matches first */
    private static function match(array $own, array $parts, array $to): array
    {
        $latin = static fn (string $s): string => str_replace(['l', ' ', "'"], ['r', '', ''], Text::bare(Spelling::write($s, 'en')));
        $all = [];
        foreach ($own as $i => $s) {
            foreach ($parts as $j => $part) {
                $rate = preg_match(Text::HAN, $s) || $to[$j] === '' ? 0.0 : Text::similar($latin($s), $latin($part));
                if ($rate >= 0.4) {
                    $all[] = [$rate, $i, $j];
                }
            }
        }
        usort($all, static fn (array $a, array $b): int => $b[0] <=> $a[0]);
        $out = array_fill(0, count($own), null);
        foreach ($all as [, $i, $j]) {
            if ($out[$i] === null && !in_array($j, $out, true)) {
                $out[$i] = $j;
            }
        }
        return $out;
    }
}
