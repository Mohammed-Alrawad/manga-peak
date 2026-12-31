<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * Grammar that needs no engine: marks at the end of a line, "three days later", how Arabic calls out to
 * somebody, and its forms for a man, a woman and several people. Composer puts whole lines together with these.
 */
final class Rules
{
    // One, two, three to ten, eleven and more. The last one stands for "a few".
    private const UNITS = [
        'second' => ['ثانية', 'ثانيتين', 'ثوانٍ', 'ثانية', 'بضع'], 'minute' => ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة', 'بضع'],
        'hour' => ['ساعة', 'ساعتين', 'ساعات', 'ساعة', 'بضع'], 'day' => ['يوم', 'يومين', 'أيام', 'يوماً', 'بضعة'],
        'night' => ['ليلة', 'ليلتين', 'ليالٍ', 'ليلة', 'بضع'], 'week' => ['أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً', 'بضعة'],
        'month' => ['شهر', 'شهرين', 'أشهر', 'شهراً', 'بضعة'], 'year' => ['سنة', 'سنتين', 'سنوات', 'سنة', 'بضع'],
    ];
    private const UNIT_NAMES = [
        '秒' => 'second', '秒钟' => 'second', '초' => 'second', '分' => 'minute', '分钟' => 'minute', '분' => 'minute', '時間' => 'hour', '小时' => 'hour', '시간' => 'hour',
        '日' => 'day', '天' => 'day', '일' => 'day', '週間' => 'week', '周' => 'week', '星期' => 'week', '주' => 'week', '주일' => 'week',
        'か月' => 'month', 'ヶ月' => 'month', 'カ月' => 'month', 'ケ月' => 'month', '月' => 'month', '개월' => 'month', '달' => 'month', '年' => 'year', '년' => 'year',
    ];
    // The units as they are written after a number.
    private const AFTER = [
        'ja' => ['second' => '秒', 'minute' => '分', 'hour' => '時間', 'day' => '日', 'week' => '週間', 'month' => 'か月', 'year' => '年'],
        'ko' => ['second' => '초', 'minute' => '분', 'hour' => '시간', 'day' => '일', 'week' => '주', 'month' => '개월', 'year' => '년'],
        'zh' => ['second' => '秒', 'minute' => '分钟', 'hour' => '小时', 'day' => '天', 'week' => '周', 'month' => '个月', 'year' => '年'],
    ];
    private const FEW = -1;
    private const NUMBERS = [
        'a' => 1, 'an' => 1, 'one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8, 'nine' => 9, 'ten' => 10,
        'eleven' => 11, 'twelve' => 12, 'twenty' => 20, 'thirty' => 30, 'hundred' => 100, 'few' => self::FEW, 'several' => self::FEW, 'some' => self::FEW,
        '数' => self::FEW, '几' => self::FEW, '몇' => self::FEW, '한' => 1, '두' => 2, '세' => 3, '네' => 4,
        'ثلاث' => 3, 'اربع' => 4, 'خمس' => 5, 'ست' => 6, 'سبع' => 7, 'ثماني' => 8, 'تسع' => 9, 'عشر' => 10, 'بضع' => self::FEW, 'عدة' => self::FEW,
    ];
    // Each finds the number, the unit and the word for "later" or "earlier".
    private const TIMES = [
        'en' => '/^(?:a )?(\w+) (second|minute|hour|day|night|week|month|year)s? (later|after|earlier|ago|before)$/D',
        'ja' => '/^([0-9]+|[一二三四五六七八九十]+|数)(秒|分|時間|日|週間|[かヶカケ]月|年)(後|前)$/uD',
        'zh' => '/^([0-9]+|[一二两三四五六七八九十]+|几|数)个?(秒钟?|分钟|小时|天|日|周|星期|月|年)(之后|以后|后|後|之前|以前|前)$/uD',
        'ko' => '/^([0-9]+|몇|한|두|세|네) ?(초|분|시간|일|주일?|개월|달|년) ?(후|뒤|전)$/uD',
    ];

    // Lines about the speaker, about others or about things, which are the same whoever hears them.
    private const TELLS = '/^(?:أنا|نحن|إن(?:ه|ها|هم)|ه[وي]|هم|لا (?:أ|ن|ي|بأس|شيء|مشكلة|أحد|داعي|وقت|فائدة)|لم (?:أ|ن|ي)|لن (?:أ|ن|ي)|س[أني]|لقد|هذا|هذه|ذلك|هناك|هنا|هيا|هيه|من ه|متى|كم|ما (?!رأي)|ليس|كان|كل|يبدو|يجب أن [أني]|علينا|عليّ|أ(?:ظن|عرف|علم|ريد|شعر|فهم|عدك|رى|تمنى|عتقد|ستطيع)|لد[يى]|رأسي|قلبي)(?!.*(?<!\p{L})[وف]?(?:ت\p{L}|أنت))/u';

    /** Whom something is said to, and which forms must agree when nobody knows exactly. */
    private const AGREE = ['him' => ['him'], 'her' => ['her'], 'many' => ['many'], 'maybe' => ['him', 'her'], 'men' => ['him', 'many'], 'any' => ['him', 'her', 'many']];

    /** A line without the marks at its end. */
    public static function bald(string $text): string
    {
        return preg_replace('/[\s.!?؟！？。…‥]+$/uD', '', $text);
    }

    /** The marks at the end of a line, in the writing of the target language: "！？" is "!؟" in Arabic. A question gets its mark even when the page has none. */
    public static function marks(string $page, string $to, bool $asks = false): string
    {
        $s = \Normalizer::normalize(preg_replace('/[。．｡]/u', '.', $page), \Normalizer::FORM_KC) ?: '';
        $s = preg_replace(['/[^.!?؟♪♡♥❤☆★]/u', '/؟/u', '/\.{2,}/', '/([!?])\1{2,}/'], ['', '?', '…', '$1$1$1'], $s);
        if ($asks && !str_contains($s, '?')) {
            $s = preg_replace('/!|$/D', '?$0', preg_replace('/\.$/D', '', $s), 1);
        }
        return match ($to) {
            'ar' => str_replace('?', '؟', $s),
            'ja' => strtr($s, ['!' => '！', '?' => '？', '.' => '。']),
            'zh' => strtr($s, ['!' => '！', '?' => '？', '.' => '。', '…' => '……']),
            default => $s,
        };
    }

    /** "Three days later". Arabic has a form for two and several for more, which engines often get wrong. */
    public static function caption(string $text, string $from, string $to): string
    {
        $said = Text::bare($text);
        if ($from === 'ar') {
            if (!preg_match('/^(بعد|قبل) (?:(\p{L}+|[0-9]+) )?(\p{L}+)$/uD', $said, $m)) {
                return '';
            }
            [, $way, $n, $word] = $m;
            foreach (self::UNITS as $unit => $forms) {
                $bare = array_map(Text::bare(...), array_slice($forms, 0, 4));
                if (in_array($word, $bare, true)) {
                    $count = $n !== '' ? self::amount($n) : ($word === $bare[1] ? 2 : ($word === $bare[0] ? 1 : 0));
                    return $count ? self::time($count, $unit, $way === 'بعد', $to) : '';
                }
            }
            return '';
        }
        if (!preg_match(self::TIMES[$from], in_array($from, ['en', 'ko'], true) ? $said : str_replace(' ', '', $said), $m)) {
            return '';
        }
        [, $number, $unit, $word] = $m;
        $n = self::amount($number);
        return $n ? self::time($n, self::UNIT_NAMES[$unit] ?? $unit, preg_match('/later|after|后|後|후|뒤/u', $word) === 1, $to) : '';
    }

    /** 3, "three", 三, 十二 and 二十三 as a number, "several" as FEW, or 0. */
    private static function amount(string $word): int
    {
        if (preg_match('/^[0-9]{1,5}$/D', $word)) {
            return (int) $word;
        }
        $number = self::NUMBERS[$word] ?? self::NUMBERS[preg_replace('/ة$/uD', '', $word)] ?? null;
        if ($number !== null) {
            return $number;
        }
        if (!preg_match('/^([一二两三四五六七八九])?(十)?([一二两三四五六七八九])?$/uD', $word, $m)) {
            return 0;
        }
        $digit = static fn (string $c): int => $c === '' ? 0 : (int) mb_strpos('一二三四五六七八九', str_replace('两', '二', $c)) + 1;
        [$tens, $ten, $ones] = [$m[1] ?? '', $m[2] ?? '', $m[3] ?? ''];
        return $ten !== '' ? ($digit($tens) ?: 1) * 10 + $digit($ones) : ($ones !== '' ? 0 : $digit($tens));
    }

    private static function time(int $n, string $unit, bool $later, string $to): string
    {
        if ($to === 'ar') {
            [$one, $two, $few, $many, $some] = self::UNITS[$unit];
            $rest = $n % 100;
            return ($later ? 'بعد ' : 'قبل ') . match (true) {
                $n === self::FEW => "$some $few",
                $n === 1 => $one,
                $n === 2 => $two,
                default => "$n " . ($rest > 2 && $rest < 11 ? $few : ($rest > 10 ? $many : $one)),
            };
        }
        if ($to === 'en') {
            return ($n === self::FEW ? 'A few' : ($n === 1 ? 'One' : $n)) . " $unit" . ($n === 1 ? '' : 's') . ($later ? ' later' : ' ago');
        }
        $word = self::AFTER[$to][$unit] ?? '';
        if ($word === '') {
            return '';
        }
        return match ($to) {
            'ko' => ($n === self::FEW ? '몇 ' : $n) . $word . ($later ? ' 후' : ' 전'),
            'ja' => ($n === self::FEW ? '数' : $n) . $word . ($later ? '後' : '前'),
            'zh' => ($n === self::FEW ? '几' : $n) . $word . ($later ? '后' : '前'),
        };
    }

    /**
     * Speaking to somebody: "doctor" is «يا دكتور», "you monster" «أيها الوحش». Some words only do so behind another
     * line, and a word that is the whole bubble loses its «يا»: «أمي!».
     */
    public static function call(string $part, string $from, string $to, bool $after = false, bool $alone = false): string
    {
        static $calls = null;
        $calls ??= [array_column(Data::entries(Data::list('calls', 'alone')), 1, 0), array_column(Data::entries(Data::list('calls', 'after')), 1, 0)];
        $said = Text::bare($part);
        $you = $from === 'en' && str_starts_with($said, 'you ');
        $word = match ($from) {
            'en' => preg_replace('/^you /', '', $said),
            'ar' => self::called($said),
            default => (string) (Words::phrase($said, $from)[1] ?? Dictionary::word($said, $from, 'en')['text'] ?? ''),
        };
        $key = mb_strtolower($word);
        $arabic = $calls[0][$key] ?? ($you || $after || $from === 'ar' ? $calls[1][$key] ?? '' : '');
        if ($arabic === '') {
            return '';
        }
        if ($to !== 'ar') {
            return ($you ? 'you ' : '') . (str_starts_with($key, 'your ') ? ucwords($key) : $word); // "Your Majesty"
        }
        return $alone ? preg_replace('/^يا (?=\S+ي$)/uD', '', $arabic) : $arabic;
    }

    /** The English word for somebody who is called in Arabic: «يا دكتور». */
    private static function called(string $said): string
    {
        static $back = null;
        $particle = '/^(?:يا|ايها|ايتها) /u';
        if ($back === null) {
            foreach ([...Data::entries(Data::list('calls', 'alone')), ...Data::entries(Data::list('calls', 'after'))] as [$english, $arabic]) {
                $back[preg_replace($particle, '', Text::bare($arabic))] ??= $english;
            }
        }
        return preg_match($particle, $said) ? $back[preg_replace($particle, '', $said)] ?? '' : '';
    }

    /** A name as people call it: «يا كايتو», «أيها الملك غارون», «يا سيد غارون». */
    public static function toName(string $name): string
    {
        return match (true) {
            !str_starts_with($name, 'ال') => "يا $name",
            preg_match('/^ال(?:سيدة?|آنسة|دكتور|أستاذ)(?!\p{L})/u', $name) === 1 => 'يا ' . mb_substr($name, 2),
            default => (preg_match('/^\S+ة(?!\p{L})/u', $name) ? 'أيتها ' : 'أيها ') . $name,
        };
    }

    /** The three forms of a line that Arabic says in another way to a woman or to several people, or null. */
    public static function forms(string $line): ?array
    {
        static $forms = null;
        if ($forms === null) {
            foreach (Data::entries(Data::list('forms')) as $row) {
                [$him, $many, $her] = [$row[0], $row[1] ?? '', $row[2] ?? ''];
                $all = ['him' => $him, 'many' => $many ?: $him, 'her' => $her ?: ($many !== '' ? self::toHer($many) : $him)];
                foreach ([$him, $all['many'], $all['her']] as $form) {
                    $forms[$form] ??= $all; // "Fall back!" is said to several people in the dictionary already
                }
            }
        }
        return $forms[$line] ?? null;
    }

    private static function toHer(string $many): string
    {
        return preg_replace(['/ؤوا(?!\p{L})/u', '/وا(?!\p{L})/u', '/و(?=ن[يا](?!\p{L}))/u', '/كم(?!\p{L})/u', '/تم(?!\p{L})/u'], ['ئي', 'ي', 'ي', 'ك', 'ت'], $many);
    }

    /** Arabic in the form for whom it is said to, a key of AGREE. '' when that form is not known. */
    public static function suit(string $arabic, string $to): string
    {
        $end = str_ends_with($arabic, '?') ? '?' : '';
        $text = $end ? substr($arabic, 0, -1) : $arabic;
        $row = self::forms($text);
        if ($row) {
            $ways = array_unique(array_map(static fn (string $who): string => $row[$who], self::AGREE[$to]));
            return count($ways) === 1 ? $ways[0] . $end : '';
        }
        if ($to === 'him') {
            return preg_match('/\p{L}{2}(?:وا|وه|وها|وهم)(?!\p{L})/u', $text) ? '' : $arabic; // said to several people, and there is only one
        }
        $many = in_array('many', self::AGREE[$to], true);
        return preg_match(self::TELLS, $text) && (!$many || !preg_match('/[كت](?!\p{L})/u', $text)) ? $arabic : '';
    }
}
