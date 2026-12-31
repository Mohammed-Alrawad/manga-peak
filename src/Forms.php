<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * One form for many spellings, only for looking things up: "don't" and "do not", 分かった and わかった,
 * 說 and 说. The loose form also leaves out endings that only give the tone: 分かったよ, 괜찮아요, 好啊.
 */
final class Forms
{
    /** Stands for a name in a line: a letter that no comic uses. */
    public const NAME = 'ꀀ';

    public const VOWELS = ['あ', 'い', 'う', 'え', 'お'];
    /** The kana that end in each of these vowels. */
    public const ENDING = ['あかがさざただなはばぱまやらわゃ', 'いきぎしじちにひびぴみり', 'うくぐすずつぬふぶぷむゆるゅ', 'えけげせぜてでねへべぺめれ', 'おこごそぞとどのほぼぽもよろょ'];

    private const SMALL = ['ぁ' => 'あ', 'ぃ' => 'い', 'ぅ' => 'う', 'ぇ' => 'え', 'ぉ' => 'お'];

    /** Which vowel goes on when a Korean syllable is drawn out: ㅘ goes on as ㅏ. */
    private const DRAWN = [0, 1, 0, 1, 4, 5, 4, 5, 8, 0, 1, 11, 8, 13, 4, 5, 20, 13, 18, 20, 20];

    /**
     * The forms of a line, from the strict to the loose.
     *
     * @return list<string>
     */
    public static function line(string $text, string $lang): array
    {
        $forms = [Text::key($text), self::canon($text, $lang)];
        return in_array($lang, ['en', 'ar'], true) ? $forms : [...$forms, self::canon($text, $lang, true)];
    }

    /**
     * The forms of a drawn sound, which is as long as the artist likes: ドーーーン, BOOOOM, 쾅쾅쾅쾅.
     *
     * @return list<string>
     */
    public static function sound(string $text): array
    {
        $written = str_replace([' ', "'"], '', Text::bare($text));
        $calm = self::small(Text::hiragana($written));
        foreach (self::ENDING as $i => $row) {
            $calm = preg_replace('/([' . $row . '])[' . self::VOWELS[$i] . 'ー]+/u', '$1ー', $calm);
        }
        // A part that was drawn out counts once, and a repeated one twice.
        $calm = preg_replace('/(.{1,4}?)\1{2,}/u', '$1$1', preg_replace('/っ+/u', 'っ', $calm));
        $root = preg_replace('/([a-z\x{0621}-\x{064A}])\1+/u', '$1', str_replace(['っ', 'ー'], '', self::press($calm)));
        return [$written, $calm, $root, preg_replace('/^(.+?)\1+$/uD', '$1', $root)];
    }

    /** Korean draws a vowel out with syllables of its own: 콰아아앙 is 쾅, 기다려어어 is 기다려. */
    public static function press(string $text): string
    {
        if (!preg_match(Text::HANGUL, $text)) {
            return $text;
        }
        $out = [];
        foreach (mb_str_split($text) as $c) {
            $n = mb_ord($c) - 0xAC00;
            $before = $out ? mb_ord($out[count($out) - 1]) - 0xAC00 : -1;
            $syllables = $n >= 0 && $n < 11172 && $before >= 0 && $before < 11172;
            if ($syllables && $before % 28 === 0 && intdiv($n, 588) === 11 && intdiv($n, 28) % 21 === self::DRAWN[intdiv($before, 28) % 21]) {
                $out[count($out) - 1] = mb_chr(0xAC00 + $before + $n % 28);
            } else {
                $out[] = $c;
            }
        }
        return implode('', $out);
    }

    public static function small(string $text): string
    {
        return strtr($text, self::SMALL);
    }

    private static function canon(string $text, string $lang, bool $loose = false): string
    {
        $bare = Text::bare($text);
        return Text::tight(match ($lang) {
            'en' => self::english($bare),
            'ar' => self::arabic($bare),
            'ja' => self::japanese($bare, $loose),
            'ko' => self::korean($bare, $loose),
            'zh' => self::chinese($bare, $loose),
        });
    }

    /** @return array<string, string> */
    private static function swaps(string $list): array
    {
        static $made = [];
        return $made[$list] ??= Data::swaps(Data::list('spellings', $list));
    }

    /** "I'm gonna fight" is "i will fight". */
    private static function english(string $s): string
    {
        $full = self::swaps('en');
        $words = array_map(static fn (string $w): string => $full[$w] ?? $full[preg_replace("/^'|'$/D", '', $w)] ?? preg_replace("/^([a-z0-9_]{2,}in)'$/D", '$1g', $w), explode(' ', $s));
        return preg_replace('/\b(?:am|are|is) going to\b/', 'will', implode(' ', $words));
    }

    /** Arabic as many people type it: ه for ة, a hamza left out. */
    private static function arabic(string $s): string
    {
        return strtr($s, ['ة' => 'ه', 'ؤ' => 'و', 'ئ' => 'ي', 'ء' => '', 'ک' => 'ك', 'گ' => 'ك', 'ی' => 'ي']);
    }

    /** 分かりましたよ is わかりましたよ, 知らねぇぞ is しらないぞ. The loose form is わかりました, しらない. */
    private static function japanese(string $text, bool $loose): string
    {
        $s = self::small(strtr(Text::hiragana(str_replace([' ', "'"], '', $text)), self::swaps('kana')));
        $s = preg_replace('/ー+/u', '', preg_replace('/([けげせぜてでねへべめれえ])ー+/u', '$1え', $s));
        $s = preg_replace('/(おれ|わたし|あたし|ぼく|きみ|おまえ|あなた|だれ)の(?=(?:だ|です|よ|か|さ)*$)/uD', '$1のもの', $s); // "mine", not "me"
        $s = preg_replace('/(?<=.[らかさなばまわがぶきけれしえせゃもてべめ])ねえ(?=[よぞぜな]|$)/uD', 'ない', strtr($s, self::swaps('spoken')), 1);
        if (!$loose) {
            return self::short($s);
        }
        if (preg_match('/^いや(?:だ|です|よ)/u', $s) && mb_strlen($s) < 7) {
            return 'いやだ'; // "I don't want to", not "no"
        }
        for ($i = 0; $i < 2; $i++) {
            $s = preg_replace('/っ+$/uD', '', $s);
            $s = preg_replace('/(?<=..)(?:(?<=[だすたいるうくつむぬぶぐんてけれめろえせ])[よねぞぜさ]|(?<=[だたいる])わ|(?<=[だたい])な|(?<=[るたいだ])の)[あえ]?$/uD', '', $s);
        }
        return self::short(preg_replace('/(?<=..)(?:なん|ん)?(?:です|だ)$/uD', '', $s));
    }

    /** Without a drawn-out sound at the end: ねえ is ね, ありがとう is ありがと. */
    private static function short(string $text): string
    {
        $s = preg_replace('/っ+$/uD', '', preg_replace('/([おこごそぞとどのほぼぽもよろょ])う/u', '$1', $text));
        foreach (self::ENDING as $i => $row) {
            $s = preg_replace('/([' . $row . '])' . self::VOWELS[$i] . '+$/uD', '$1', $s);
        }
        return mb_strlen($s) > 1 ? $s : $text; // ええ is "yes", え is not
    }

    /** 괜찮아요 is 괜찮아, 농담이에요 is 농담이야, 시간을 is 시간. After a name the particles have one form: 은 is 는. */
    private static function korean(string $text, bool $loose): string
    {
        $s = strtr(str_replace(' ', '', preg_replace('/([가-힣]{2,})[을를](?= )/u', '$1', $text)), self::swaps('ko'));
        if (str_contains($s, self::NAME)) {
            $s = preg_replace(['/ꀀ(?:입니다|이에요|예요|이야|이다|야|아)$/uD', '/ꀀ이(?=[랑냐])/u'], ['ꀀ다', 'ꀀ'], $s);
            $s = strtr($s, ['ꀀ은' => 'ꀀ는', 'ꀀ이' => 'ꀀ가', 'ꀀ을' => 'ꀀ를', 'ꀀ과' => 'ꀀ와']);
        }
        if (!$loose) {
            return $s;
        }
        foreach (['(?:입니다|이에요|이예요|이야)' => '이다', '[예에]요' => '야', '죠' => '지', '요' => ''] as $end => $to) {
            $s = preg_replace('/(?<=.)' . $end . '$/uD', $to, $s);
        }
        return $s;
    }

    /** 沒有時間了啊 is 没时间了. */
    private static function chinese(string $text, bool $loose): string
    {
        static $simple = null;
        $simple ??= array_column(array_map('mb_str_split', mb_str_split(str_replace("\n", '', Data::list('han')), 2)), 1, 0);
        $s = strtr(strtr(str_replace(' ', '', $text), $simple), self::swaps('zh'));
        return $loose ? preg_replace(['/(?<=..)[啊呀啦哦喔哟嘛哇呐噢欸]+$/uD', '/(?<=...)呢$/uD'], '', $s) : $s;
    }
}
