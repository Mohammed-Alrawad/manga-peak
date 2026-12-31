<?php

declare(strict_types=1);

namespace MangaPeak;

use Normalizer;

/** Letters and scripts: what every part of the engine needs to compare two texts. */
final class Text
{
    /** The five languages, in the order of the columns in data/. */
    public const LANGS = ['en', 'ar', 'ja', 'ko', 'zh'];

    public const KANA = '/[\x{3041}-\x{3096}\x{30A1}-\x{30FA}]/u';
    public const HANGUL = '/[\x{AC00}-\x{D7A3}]/u';
    public const HAN = '/[\x{3400}-\x{9FFF}々]/u';
    public const LATIN = '/[A-Za-z\x{00C0}-\x{024F}]/u';
    public const ARABIC = '/[\x{0621}-\x{064A}\x{0671}-\x{06D3}]/u';

    /** @var array<string, string> what bare() has answered already */
    private static array $bared = [];

    /**
     * Text from outside: takes out control characters and marks that hide or reverse letters,
     * and cuts endless text. It still has to be escaped on its way into a page.
     */
    public static function plain(mixed $text, int $most = 600): string
    {
        $s = is_scalar($text) ? mb_scrub((string) $text, 'UTF-8') : '';
        $s = Normalizer::normalize($s, Normalizer::FORM_C) ?: '';
        $s = preg_replace(['/\r\n?/', '/[\x{0000}-\x{0009}\x{000B}-\x{001F}\x{007F}-\x{009F}]/u', '/[\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2069}\x{FEFF}]/u'], ["\n", ' ', ''], $s);
        return mb_substr($s, 0, $most);
    }

    /** Only the letters, in one form. Arabic loses its vowel marks, and every alef looks the same. */
    public static function bare(string $text): string
    {
        if (isset(self::$bared[$text])) {
            return self::$bared[$text];
        }
        $s = str_replace(['‘', '’', '`', '´'], "'", $text);
        $s = mb_strtolower(Normalizer::normalize($s, Normalizer::FORM_KC) ?: '');
        $s = preg_replace(['/[\x{0640}\x{064B}-\x{0652}\x{0670}]/u', '/[أإآٱ]/u', '/ى/u', "/[^\\p{L}\\p{N}ー']+/u"], ['', 'ا', 'ي', ' '], $s);
        if (count(self::$bared) > 4000) {
            self::$bared = [];
        }
        return self::$bared[$text] = trim($s, ' ');
    }

    /** The form in which two texts are compared: letters and digits only. */
    public static function key(string $text): string
    {
        return self::tight(self::bare($text));
    }

    public static function tight(string $text): string
    {
        return str_replace([' ', "'", 'ー'], '', $text);
    }

    /** Language of a text, judged by its letters, or ''. The hint decides for text in Han characters only. */
    public static function script(string $text, string $hint = ''): string
    {
        return match (true) {
            preg_match(self::HANGUL, $text) === 1 => 'ko',
            preg_match(self::KANA, $text) === 1 => 'ja',
            preg_match(self::HAN, $text) === 1 => $hint === 'ja' ? 'ja' : 'zh',
            preg_match(self::ARABIC, $text) === 1 => 'ar',
            preg_match(self::LATIN, $text) === 1 => 'en',
            default => '',
        };
    }

    public static function hiragana(string $text): string
    {
        return preg_replace_callback('/[\x{30A1}-\x{30F6}]/u', static fn (array $m): string => mb_chr(mb_ord($m[0]) - 0x60), $text);
    }

    public static function first(string $text): string
    {
        return mb_substr($text, 0, 1);
    }

    /** A line in capital letters the way people write it: "WAIT... I SAID NO!" is "Wait... I said no!". Others stay as they are. */
    public static function calm(string $text): string
    {
        if (preg_match('/\p{Ll}/u', $text) || !preg_match('/\p{Lu}.*\p{Lu}/su', $text)) {
            return $text;
        }
        return preg_replace_callback('/(?:^|[.!?…]["”’)]*\s)\s*["“‘(]*\p{Ll}|\bi\b/u', static fn (array $m): string => mb_strtoupper($m[0]), mb_strtolower($text));
    }

    /** How many letters have to change to make one text out of the other. */
    public static function edits(string $a, string $b): int
    {
        // levenshtein() counts bytes, so every letter gets a byte of its own first.
        $map = [];
        $short = static function (string $s) use (&$map): ?string {
            foreach (mb_str_split($s) as $c) {
                $map[$c] ??= count($map) < 255 ? chr(count($map) + 1) : null;
                if ($map[$c] === null) {
                    return null;
                }
            }
            return strtr($s, $map);
        };
        [$x, $y] = [$short($a), $short($b)];
        return $x === null || $y === null ? (int) (levenshtein($a, $b) / 2) : levenshtein($x, $y);
    }

    /** 0 to 1, so that slightly misread text still finds its line. */
    public static function similar(string $a, string $b): float
    {
        return $a === '' || $b === '' ? 0.0 : 1 - self::edits($a, $b) / max(mb_strlen($a), mb_strlen($b));
    }
}
