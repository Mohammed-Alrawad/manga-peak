<?php

declare(strict_types=1);

namespace MangaPeak;

use Normalizer;

/** The last touch on a translation: marks, spaces, spelling, and spoken forms in place of written ones. These are rules, not a language model. */
final class Polish
{
    private const SPOKEN = [
        'ar' => ['/سوف (?=[أنيت])/u' => 'س', '/على الإطلاق/u' => 'أبداً', '/يرجى /u' => 'أرجوك، ', '/هل يمكنك أن/u' => 'أيمكنك أن', '/لا أستطيع أن/u' => 'لا أقدر أن'],
        'en' => [
            '/\b(I) am (?=\w)/' => "$1'm ", '/\b(you|we|they)(?: are) (?=\w)/i' => "$1're ", '/\b(it|that|he|she|there|what|who|where) is (?=\w)/i' => "$1's ",
            '/\b(do|does|did|is|are|was|were|has|have|had|would|could|should) not\b/i' => "$1n't", '/\bcannot\b/i' => "can't", '/\bwill not\b/i' => "won't",
            '/\b(I|you|he|she|it|we|they) will (?=\w)/i' => "$1'll ", '/\blet us\b/i' => "let's",
        ],
    ];

    // What engines leave out of Arabic words: hamzas, and the tanwin at the end. Only words that can hardly mean anything else.
    private const ARABIC = [
        '/(?<!\p{L})([وف]?)ا(?=(?:يها|يتها|ين|نا|نت|نتم|نتما|نتن|و|يضا|بدا|هلا|خيرا|حيانا)(?!\p{L}))/u' => '$1أ',
        '/(?<!\p{L})([وف]?)ا(?=(?:لى|ذا)(?!\p{L}))/u' => '$1إ',
        '/\x{064B}ا/u' => 'اً',
        '/(?<!\p{L})([وف]?(?:جد|جيد|حق|مجدد|شكر|عذر|عفو|أبد|دائم|أيض|حسن|مرحب|أهل|سهل|مع|فور|حال|قليل|كثير|جميع|تمام|سريع|قريب|بعيد|أخير|أحيان|لاحق|سابق|حالي|مبكر|غالب|طبع|حتم|مطلق|وداع|مهل|سحق|تب|شيئ|أحد|شخص|يوم|عام|واحد|وحيد|سعيد|رائع|جميل|هادئ|ساكن|جزيل|(?<!قد )غد|أول(?=ا(?:\s*[^\p{L}\s]|$))))ا(?![\p{L}\p{M}])/uD' => '$1اً',
    ];
    // «تلك السيف»: engines keep the gender that a word has in the other language. These are masculine for sure.
    private const POINTS = '/(?<!\p{L})([وفبلك]?)(هذه|تلك)(?=\s+ال(?:سيف|خنجر|سهم|رمح|سلاح|خاتم|مفتاح|كتاب|باب|بيت|منزل|قصر|برج|جبل|بحر|نهر|جسر|كهف|مكان|عالم|كنز|سر|وحش|تنين|شيطان|رجل|ولد|فتى|صبي|شاب|ملك|قائد|فارس|ساحر|لص|صوت|اسم|وجه|قلب|حلم|كابوس|شيء|فخ|جرح|خدش|ألم|خطأ|وعد|قرار|سؤال|طعام|حجر|ضوء|ظل|كلب|قط|حصان)(?!\p{L}))/u';

    /** Punctuation in the habits of the target language. */
    public static function tidy(string $text, string $to): string
    {
        $s = trim(preg_replace(['/\s+/u', '/\.{3,}|(?:\. ){2,}\.?|…\.+/u', '/(\p{L})\1{4,}/u'], [' ', '…', '$1$1$1'], Normalizer::normalize($text, Normalizer::FORM_C) ?: ''));
        if ($to === 'ar') {
            $s = preg_replace('/\s+([!؟،؛…])/u', '$1', strtr($s, ['?' => '؟', '？' => '؟', '！' => '!', ',' => '،', ';' => '؛']));
            $s = preg_replace('/^نجاح باهر/u', 'واو', $s); // what engines make of "wow"
            return mb_strlen($s) < 60 ? preg_replace('/([^.])\.$/uD', '$1', $s) : $s; // short spoken lines carry no full stop
        }
        if (in_array($to, ['ja', 'zh'], true)) {
            return $s;
        }
        $s = preg_replace('/\s+([!?…,.])/u', '$1', strtr($s, ['！' => '!', '？' => '?']));
        return preg_replace_callback('/^\p{Ll}/u', static fn (array $m): string => mb_strtoupper($m[0]), $s);
    }

    /** The answer of an engine or the AI, polished, or '' when it is none: an engine that hands the line back has not translated it. */
    public static function answer(string $answer, string $asked, string $from, string $to): string
    {
        $s = self::settle(trim($answer), $from, $to);
        if ($s === '' || Text::key($s) === Text::key($asked) || preg_match('/^\[[^\]]*\]$/uD', $s)) {
            return '';
        }
        if ($to === 'ar') {
            $s = preg_replace_callback(self::POINTS, static fn (array $m): string => $m[1] . ($m[2] === 'هذه' ? 'هذا' : 'ذلك'), preg_replace(array_keys(self::ARABIC), array_values(self::ARABIC), $s));
        }
        $spoken = self::SPOKEN[$to] ?? [];
        return self::tidy(preg_replace(array_keys($spoken), array_values($spoken), $s), $to);
    }

    /** A known line in the marks of this page, which may shout or ask where the other one did not. */
    public static function finish(string $said, string $page, string $to, bool $asks = false): string
    {
        $start = preg_match('/^\s*(?:…|‥|\.{2,}|・{2,})/u', $page) ? '…' : '';
        return self::tidy($start . preg_replace('/^…+/u', '', Rules::bald($said)) . Rules::marks(self::end($page), $to, $asks), $to);
    }

    /** A remembered line stays as it was written, unless the marks of its page were others. */
    public static function fit(string $target, string $source, string $page, string $to): string
    {
        return Rules::marks(self::end($page), 'en') === Rules::marks(self::end($source), 'en') ? $target : self::finish($target, $page, $to);
    }

    /** The words of a system window or a thought, which stand between brackets: [kind of bracket, text]. */
    public static function unbox(string $text): array
    {
        return preg_match('/^\s*([\[【(（])([^\[\]【】()（）]+)[\]】)）]\s*$/uD', $text, $m) ? [$m[1], $m[2]] : ['', $text];
    }

    public static function box(string $text, string $kind, string $to): string
    {
        [$round, $wide] = [$kind === '(' || $kind === '（', in_array($to, ['ja', 'zh'], true)];
        [$open, $close] = $wide ? ($round ? ['（', '）'] : ['【', '】']) : ($round ? ['(', ')'] : ['[', ']']);
        return $open . $text . $close;
    }

    /** Letters of the original that an engine left behind: known words are translated, the rest is spelled out. */
    private static function settle(string $text, string $from, string $to): string
    {
        if (in_array($to, ['ja', 'ko', 'zh'], true)) {
            return $text;
        }
        $left = $from === 'ar' && $to !== 'ar' ? '/[\x{0621}-\x{0652}\x{0670}-\x{06D3}]+/u' : '/[\x{3041}-\x{30FF}\x{3400}-\x{9FFF}가-힣々]+/u';
        return preg_replace_callback($left, static function (array $m) use ($from, $to): string {
            $word = (Words::phrase($m[0], $from) ?? Words::sound($m[0], $from))[$to === 'ar' ? 0 : 1] ?? '';
            return $word !== '' ? $word : (preg_match(Text::HAN, $m[0]) ? "[$m[0]]" : Spelling::write($m[0], $to));
        }, $text);
    }

    /** The marks at the end of a text. */
    private static function end(string $text): string
    {
        return preg_match('/[^\p{L}\p{N}]*$/uD', $text, $m) ? $m[0] : '';
    }
}
