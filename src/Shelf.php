<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * Lines of one language, each with the number of the row it belongs to. get() finds the same words however they are
 * written, and near() a longer line in English or Arabic in which up to every tenth letter was misread.
 */
final class Shelf
{
    // Words that make a question of a line even when its mark was not read.
    private const ASKS = [
        'en' => "/^(?:what|who|whom|whose|where|when|why|how|which|is|are|am|was|were|do|does|did|can|could|will|would|should|shall|have|has|may|isn't|aren't|wasn't|don't you|didn't|doesn't|won't|can't you|wouldn't)\\b/i",
        'ar' => '/^[و\s]*(?:هل|ماذا|ما|من|أين|اين|متى|كيف|لماذا|كم|أي|بماذا|لمن|أليس|ألا|ألم)\s/u',
        'ja' => '/[何誰]|なに|なん|だれ|どこ|どう|なぜ|いつ|どんな|どれ|どっち|どちら|いくら|いくつ|かい?$|だと$|って$/uD',
        'ko' => '/뭐|뭘|무슨|무엇|누구|누가|누굴|어디|왜|어떻|어때|어쩌|언제|어떤|얼마|몇|어느|까$|냐$|니$/uD',
        'zh' => '/吗|嗎|什么|什麼|谁|誰|哪|怎|为何|為何|几|多少|是不是|有没有|难道|難道|何/u',
    ];

    /**
     * @param string $group what the lines are: "lines", "words", "names" or "sounds"
     * @param list<array<string, int>> $maps one table for each form, from the strict to the loose
     * @param array<int, list<array{0: string, 1: string, 2: int, 3: int}>> $long the longer lines, by their length
     */
    public function __construct(private string $lang, private string $group, private array $maps = [], private array $long = [])
    {
    }

    /** @return array{maps: array, long: array} what a shelf holds, to be kept */
    public function contents(): array
    {
        return ['maps' => $this->maps, 'long' => $this->long];
    }

    public static function asks(string $text, string $lang): bool
    {
        return preg_match(self::ASKS[$lang], trim($text)) === 1;
    }

    public static function asking(string $text): bool
    {
        return preg_match('/[?？؟]/u', $text) === 1;
    }

    /** With the mark "?" the line is a question, which only a question finds. With "!" only a shout does: "haah" is a sigh, "haah!" is none. */
    public function add(string $text, int $row, string $mark = ''): void
    {
        $key = Text::key($text);
        if ($key === '') {
            return;
        }
        foreach ($this->forms($text) as $i => $form) {
            $this->maps[$i][$form . $mark] ??= $row;
        }
        $length = mb_strlen($key);
        if ($length > 8 && $this->group === 'lines' && in_array($this->lang, ['en', 'ar'], true)) {
            $this->long[$length][] = [$key, $text, self::letters($key), $row];
        }
    }

    public function get(string $text): ?int
    {
        if (Text::key($text) === '') {
            return null;
        }
        // A question may have lost its mark, and a statement may carry one.
        $marks = self::asking($text) ? ['?', ''] : [...(preg_match('/[!！]/u', $text) ? ['!'] : []), '', ...(self::asks($text, $this->lang) ? ['?'] : [])];
        $forms = $this->forms($text);
        foreach ($marks as $mark) {
            foreach ($forms as $i => $form) {
                if (isset($this->maps[$i][$form . $mark])) {
                    return $this->maps[$i][$form . $mark];
                }
            }
        }
        return null;
    }

    /** @param callable(string, string): bool $same whether two lines that look alike really mean the same */
    public function near(string $text, callable $same): ?int
    {
        $key = Text::key($text);
        $length = mb_strlen($key);
        if ($length < 10) {
            return null;
        }
        $letters = self::letters($key);
        $best = null;
        for ($n = (int) floor($length * 0.9); $n <= ceil($length / 0.9); $n++) {
            $most = (int) floor(max($n, $length) * 0.1);
            foreach ($this->long[$n] ?? [] as [$other, $line, $set, $row]) {
                if (substr_count(decbin($letters ^ $set), '1') > $most * 2) {
                    continue; // too many other letters: no need to count
                }
                $off = Text::edits($key, $other);
                if ($off <= $most && ($best === null || $off < $best[0]) && $same($text, $line)) {
                    $best = [$off, $row];
                }
            }
        }
        return $best[1] ?? null;
    }

    /** @return list<string> */
    private function forms(string $text): array
    {
        return $this->group === 'sounds' ? Forms::sound($text) : Forms::line($text, $this->lang);
    }

    /** Which letters stand in a text, as the bits of a number. */
    private static function letters(string $key): int
    {
        $set = 0;
        foreach (mb_str_split($key) as $c) {
            $set |= 1 << (mb_ord($c) & 31);
        }
        return $set;
    }
}
