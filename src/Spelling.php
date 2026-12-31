<?php

declare(strict_types=1);

namespace MangaPeak;

use Normalizer;

/** Writes a sound or a name in the letters of another language: カイト is "Kaito" and «كايتو». */
final class Spelling
{
    /** The parts of a Korean syllable: how it begins, its vowel, how it ends. */
    private const KOREAN = [
        ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'],
        ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'],
        ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'],
    ];

    private const FROM_ARABIC = [
        'ا' => 'a', 'أ' => 'a', 'إ' => 'i', 'آ' => 'aa', 'ء' => '', 'ئ' => 'e', 'ؤ' => 'o', 'ب' => 'b', 'ت' => 't', 'ث' => 'th', 'ج' => 'j', 'ح' => 'h',
        'خ' => 'kh', 'د' => 'd', 'ذ' => 'dh', 'ر' => 'r', 'ز' => 'z', 'س' => 's', 'ش' => 'sh', 'ص' => 's', 'ض' => 'd', 'ط' => 't', 'ظ' => 'z', 'ع' => 'a',
        'غ' => 'gh', 'ف' => 'f', 'ق' => 'q', 'ك' => 'k', 'ل' => 'l', 'م' => 'm', 'ن' => 'n', 'ه' => 'h', 'ة' => 'a', 'و' => 'o', 'ي' => 'i', 'ى' => 'a',
    ];

    // Several Latin letters with one sound, then single ones, then vowels at the beginning of a word.
    private const TO_ARABIC = [
        '/tch/' => 'تش', '/sh/' => 'ش', '/ch/' => 'تش', '/ts/' => 'تس', '/th/' => 'ث', '/ph/' => 'ف', '/ng(?=$|[^aeiou])/D' => 'نغ',
        '/kk/' => 'ك', '/(oo|ou)/' => 'و', '/(ee|ea|ae)/' => 'ي', '/(eo|eu)/' => 'و', '/([a-z])\1/' => '$1',
    ];
    private const ONE = [
        'a' => 'ا', 'b' => 'ب', 'c' => 'ك', 'd' => 'د', 'e' => 'ي', 'f' => 'ف', 'g' => 'غ', 'h' => 'ه', 'i' => 'ي', 'j' => 'ج', 'k' => 'ك', 'l' => 'ل', 'm' => 'م',
        'n' => 'ن', 'o' => 'و', 'p' => 'ب', 'q' => 'ق', 'r' => 'ر', 's' => 'س', 't' => 'ت', 'u' => 'و', 'v' => 'ف', 'w' => 'و', 'x' => 'كس', 'y' => 'ي', 'z' => 'ز',
    ];
    private const FIRST = ['a' => 'أ', 'e' => 'إي', 'i' => 'إي', 'o' => 'أو', 'u' => 'أو'];

    public static function write(string $text, string $to): string
    {
        $latin = self::latin($text);
        return $to === 'ar' ? self::arabic($latin) : preg_replace_callback('/(^|\s)\p{L}/u', static fn (array $m): string => mb_strtoupper($m[0]), $latin);
    }

    /** Kana, Hangul and Arabic in Latin letters. Other characters stay as they are. */
    private static function latin(string $text): string
    {
        static $kana = null;
        $kana ??= array_column(array_map(static fn (string $pair): array => explode('=', $pair), preg_split('/\s+/', trim(Data::list('spellings', 'roman')))), 1, 0);

        $s = preg_replace('/(.)ー+/u', '$1', Text::hiragana(Normalizer::normalize($text, Normalizer::FORM_KC) ?: ''));
        $s = preg_replace_callback(Text::HANGUL, static function (array $m): string {
            $n = mb_ord($m[0]) - 0xAC00;
            return self::KOREAN[0][intdiv($n, 588)] . self::KOREAN[1][intdiv($n % 588, 28)] . self::KOREAN[2][$n % 28];
        }, $s);
        $s = preg_replace_callback('/[\x{3041}-\x{3096}]{1,2}/u', static fn (array $m): string => $kana[$m[0]] ?? strtr($m[0], $kana), $s);
        $s = strtr(preg_replace('/[\x{0640}\x{064B}-\x{0652}\x{0670}]/u', '', $s), self::FROM_ARABIC);
        return str_replace('っ', '', preg_replace('/っ+(?=([a-z]))/u', '$1', $s)); // a small tsu doubles the letter behind it
    }

    /** Latin letters written with Arabic ones, close to how they sound. */
    private static function arabic(string $latin): string
    {
        $words = preg_split('/(\s+)/u', mb_strtolower($latin), -1, PREG_SPLIT_DELIM_CAPTURE);
        return implode('', array_map(static function (string $word): string {
            $s = preg_replace_callback('/^[aeiou]/', static fn (array $m): string => self::FIRST[$m[0]], $word);
            return strtr(preg_replace(array_keys(self::TO_ARABIC), array_values(self::TO_ARABIC), $s), self::ONE);
        }, $words));
    }
}
