<?php

declare(strict_types=1);

namespace MangaPeak;

use Closure;

/**
 * Puts the translation of a line together from parts that are all known, without an engine:
 *
 *   "No! Wait!"                sentence by sentence, then clause by clause
 *   "W-wait!", やめろぉぉっ！     stuttering and drawn-out shouts
 *   "Three days later"         captions with a number
 *   "Thank you, doctor!"       whoever is spoken to: يا دكتور
 *   "But I can't"              a word in front of a known line
 *
 * One unknown part, and there is no answer: half a sentence would only mislead. Into Japanese, Korean and
 * Chinese only whole sentences and captions are put together.
 */
final class Composer
{
    private const END = '.!?…‥。！？؟~〜♪♡♥';
    private const CROWD = '/^(?:جميعاً|سيداتي وسادتي|يا (?:رفاق|أصدقائي|رجال|أولاد|فتيات|أطفال)|أيها (?:الحمقى|الأوغاد|الجبناء|الأبطال|الجنود|الحراس|الفرسان|الطلاب|البشر|الوحوش|اللصوص|القراصنة))$/uD';
    private const HERS = '/^(?:أيتها|(?:يا )?(?:سيد(?:ة|تي)|آنسة|أمي|أختي|جدتي|خالتي|عمتي|ابنتي|فتاة))(?!\p{L})|(?:-تشان| نونا| أوني)$/uD';

    /** @var array<string, string> whoever this line calls: "him", "her", "many" or "maybe" */
    private array $people = [];
    /** The same for all of them together, once they are known. */
    private string $whom = '';
    /** Arabic and English are the two languages whose clauses can be put together like this. */
    private bool $near;

    /**
     * @param Closure(string, bool): string $find looks one part up. With true it may only answer with something that makes
     *     sense by itself. A part of a question ends in "?", and so does an answer that is one.
     * @param Closure(string): string|null $person the Arabic of a part that is nothing but a name, with its title
     * @param bool $guess a name does not tell whether Arabic must speak to a man or a woman. Then there is no answer, unless
     *     this asks for the likely one.
     */
    public function __construct(private string $from, private string $to, private Closure $find, private ?Closure $person = null, private bool $guess = false)
    {
        $this->near = in_array($to, ['ar', 'en'], true);
    }

    /** The translation, or ''. */
    public function line(string $line): string
    {
        $text = preg_replace('/\b(Mr|Mrs|Ms|Dr|St)\./', '$1', trim($line));
        preg_match_all('/[^' . self::END . ']+[' . self::END . '"”」』)]*/u', $text, $m);
        $sentences = $m[0];
        $this->people = [];
        $this->whom = '';
        $out = $this->read($sentences);
        if ($this->people && $out) { // only now it is known to whom all of it is said
            $kinds = array_values(array_unique($this->people));
            // "Mom! Dad! Run!" calls two people, while "Kaito, you idiot!" may call one or two men.
            $this->whom = match (true) {
                count($this->people) === 1 => $kinds[0],
                in_array('many', $kinds, true) || (in_array('him', $kinds, true) && in_array('her', $kinds, true)) => 'many',
                $kinds === ['him'] => 'men',
                default => 'any',
            };
            if ($this->whom === 'any' && preg_grep('/^أيها /u', array_keys($this->people))) {
                return ''; // "Maria, you idiot!"
            }
            $out = $this->read($sentences);
        }
        return $out ? (preg_match('/^[….]/u', $text) ? '…' : '') . implode($this->to === 'ja' || $this->to === 'zh' ? '' : ' ', $out) : '';
    }

    /** @return list<string> every sentence in the other language, or none when one of them is unknown */
    private function read(array $sentences): array
    {
        $out = [];
        foreach ($sentences as $sentence) {
            preg_match('/^([^' . self::END . '"”」』)]*)(.*)$/suD', trim($sentence), $m);
            [, $words, $end] = $m;
            // Dots often cut one sentence into pieces ("I… can't… stay"), so such a piece must make sense by itself.
            $known = $this->sentence(trim($words), count($sentences) > 1 && !preg_match('/[!?！？؟]/u', $end), Shelf::asking($end) ? '?' : '');
            if ($known === '') {
                return [];
            }
            $out[] = preg_replace_callback('/^[a-z]/', static fn (array $m): string => strtoupper($m[0]), Rules::bald($known)) . Rules::marks($end, $this->to, preg_match('/[?؟？]\s*$/uD', $known) === 1);
        }
        return $out;
    }

    private function sentence(string $part, bool $alone, string $ask): string
    {
        $called = $this->near ? $this->calls(Rules::call($part, $this->from, $this->to, alone: true)) : '';
        $known = $called !== '' ? $called : $this->simple($part, $alone, $ask);
        if ($known !== '') {
            return $known;
        }
        $rest = $this->unstutter($part);
        $word = $rest !== '' ? $this->simple($rest, true, $ask) : '';
        if ($word !== '') {
            $first = Text::first($word);
            return match ($this->to) {
                'ar' => "$first-$word",
                'en' => mb_strtoupper($first) . '-' . mb_strtolower($first) . mb_substr($word, 1),
                default => $word,
            };
        }
        $led = Dictionary::lead($part, $this->from, $this->to);
        if ($led) {
            $behind = $this->behindLead($led['row'], $led['rest'], $ask);
            if ($behind !== null) {
                return $behind;
            }
        }
        return $this->near ? $this->clauses($part, $ask) : '';
    }

    /** "But I can't", "Hey, wait", "Thanks, doctor". Null when what stands behind the first word is unknown, '' when nothing can be said at all. */
    private function behindLead(array $row, string $rest, string $ask): ?string
    {
        $comma = str_ends_with($row['ar'] ?? '', '،'); // "Hey," stands apart, "but" does not
        $who = $comma ? $this->toWhom($rest) : '';
        $first = $row[$this->to];
        if ($this->to === 'ar' && $this->whom !== '') {
            $first = preg_replace_callback('/^[^،]+/u', fn (array $m): string => Rules::suit($m[0], $this->whom) ?: (Rules::forms($m[0]) ? '' : $m[0]), $row['ar']);
        }
        if (!preg_match('/\p{L}/u', $first)) {
            return '';
        }
        if ($who !== '') {
            return $this->to === 'ar' ? preg_replace('/،$/uD', '', $first) . ' ' . $this->behind($who, $first) : "$first, $who";
        }
        $after = $this->simple($rest, true, $ask);
        if ($after === '') {
            return null;
        }
        return match ($this->to) {
            'ja' => $first . ($comma ? '、' : '') . $after,
            'zh' => $first . ($comma ? '，' : '') . $after,
            'ar' => $first . ($first === 'و' ? '' : ' ') . $after,
            default => $first . ($comma ? ',' : '') . ' ' . $this->small($after),
        };
    }

    /** "Hey, wait": every clause must make sense by itself, or a list of words would pass as a sentence. */
    private function clauses(string $part, string $ask): string
    {
        if ($this->from === 'ar') {
            $part = preg_replace('/\s+(?=(?:يا|أيها|ايها|أيتها|ايتها)\s)/u', '، ', $part);
        }
        $clauses = array_values(array_filter(array_map('trim', preg_split('/[,،、，;؛—–]+/u', $part)), static fn (string $s): bool => $s !== ''));
        if (count($clauses) < 2 || count($clauses) > 4) {
            return '';
        }
        $same = count(array_unique(array_map(Text::bare(...), $clauses))) === 1; // "Hot, hot, hot"
        $names = array_map($this->named(...), $clauses);
        if (!$same && count(array_filter($names)) > 1) {
            return ''; // two people are spoken to in other words than one
        }
        $said = $asks = false; // whether the clause before says something, so that this one can be whom it is said to
        $found = $gaps = [];
        foreach ($clauses as $i => $clause) {
            $who = $said ? $this->toWhom($clause) : ($i === 0 ? $this->calls(Rules::call($clause, $this->from, $this->to)) : '');
            $is = $who !== '' ? $who : $this->simple($clause, !$same, $i === count($clauses) - 1 ? $ask : '');
            if ($is === '') {
                return '';
            }
            $said = $who === '' && $names[$i] === '';
            if ($said) {
                $asks = preg_match('/[?؟]\s*$/uD', $is) === 1;
            }
            // Arabic puts no comma between a line and whom it is said to: "شكراً لك يا دكتور".
            $gaps[] = $i === 0 ? '' : ($this->to !== 'ar' ? ', ' : ($who !== '' ? ' ' : '، '));
            $found[] = $i && $said ? $this->small(Rules::bald($is)) : Rules::bald($is);
        }
        if (str_starts_with($names[0], 'ال')) {
            foreach ($found as $line) {
                $forms = Rules::forms(preg_replace('/\?$/D', '', $line));
                if ($forms && $forms['him'] !== $forms['many']) {
                    $found[0] = Rules::toName($names[0]); // "أيها القائد غارون، انتظر"
                    break;
                }
            }
        }
        $out = $found[0];
        for ($i = 1; $i < count($found); $i++) {
            $out .= $gaps[$i] . $this->behind($found[$i], $found[$i - 1]);
        }
        return $out . ($asks ? '?' : '');
    }

    /** A part that is known as it is, as a caption, or without its drawn-out end. */
    private function simple(string $part, bool $alone, string $ask = ''): string
    {
        $name = $this->named($part);
        if ($name !== '') {
            $this->calls(Rules::toName($name), $name);
        }
        $is = ($this->find)($part . $ask, $alone) ?: Rules::caption($part, $this->from, $this->to);
        foreach ($is === '' ? $this->calm($part) : [] as $way) {
            $is = $is ?: ($this->find)($way . $ask, $alone);
        }
        return $is !== '' && $this->whom !== '' && $name === '' ? Rules::suit($is, $this->whom) : $is;
    }

    private function named(string $part): string
    {
        return $this->to === 'ar' && $this->person ? ($this->person)($part) : '';
    }

    /** Whom something is said to, behind it: "شكراً لك يا كايتو". */
    private function toWhom(string $part): string
    {
        $name = $this->named($part);
        $called = $this->near ? $this->calls(Rules::call($part, $this->from, $this->to, after: true)) : '';
        return $called === '' && $name !== '' ? $this->calls(Rules::toName($name), $name) : $called;
    }

    /** Remembers who is called. Kaito, Zoro and Ricardo are men, other names do not tell. */
    private function calls(string $is, string $name = ''): string
    {
        if ($is !== '' && $this->to === 'ar') {
            $this->people[preg_replace('/^يا /u', '', $is)] = match (true) {
                preg_match(self::CROWD, $is) === 1 => 'many',
                preg_match(self::HERS, $is) === 1 => 'her',
                $name === '' || preg_match('/^(?:أيها|يا سيد) |-كون$|[تدر]و(?:-\p{L}+)?$/uD', $is) === 1 => 'him',
                !$this->guess => 'maybe',
                preg_match('/[اةى](?:-\p{L}+)?$/uD', $name) === 1 => 'her',
                default => 'him',
            };
        }
        return $is;
    }

    /** "انتظروا جميعاً", but "آسف يا رفاق". */
    private function behind(string $who, string $before): string
    {
        return $who === 'جميعاً' && !preg_match('/(?:وا|وني|كم|تم|ون)(?!\p{L})|^(?:شكراً|صباح|مساء|مرحباً|أهلاً|وداعاً|إلى اللقاء|تهانينا|هيا)/u', $before) ? 'يا رفاق' : $who;
    }

    /** "Yes, yes" */
    private function small(string $text): string
    {
        return $this->to === 'en' ? preg_replace_callback('/^[A-Z](?=[a-z])/', static fn (array $m): string => strtolower($m[0]), $text) : $text;
    }

    /**
     * "Nooooo" is "no", 待てーっ is 待て, 기다려어어 is 기다려.
     *
     * @return list<string>
     */
    private function calm(string $text): array
    {
        $ways = match ($this->from) {
            'ko' => [Forms::press($text)],
            'ja' => [preg_replace('/[ーっッぁぃぅぇぉァィゥェォ~〜]+$/uD', '', $text)],
            default => [preg_replace('/(\p{L})\1{2,}/u', '$1', $text), preg_replace('/(\p{L})\1{2,}/u', '$1$1', $text)],
        };
        return array_values(array_filter($ways, static fn (string $s): bool => $s !== '' && $s !== $text));
    }

    /** What follows a stutter: "W-w-wait" is "wait", わ、わかった is わかった. A short word before a comma is none: "No, not me". */
    private function unstutter(string $text): string
    {
        if (preg_match('/^(\p{L}{1,2})(?:[-‐–—~]\1)*[-‐–—~](?=\1)/iu', $text, $m)) {
            return substr($text, strlen($m[0]));
        }
        if (preg_match('/^(\p{L}{1,2})(?:[、,，…・.]+\s*\1)*[、,，…・.]+\s*(?=\1)/iu', $text, $m) && ($m[1] === '뭐' || !Words::phrase($m[1], $this->from))) {
            return substr($text, strlen($m[0]));
        }
        // だ、大丈夫: the first sound of a word in Han characters. Those that are a word or a cry of their own are left out.
        return $this->from === 'ja' && preg_match('/^(?:[かがきぎくぐけげこごしじすずせぜそぞただちつてどにぬひびふぶべぼまみむめもゆらりるれろわ][、,，…・]+\s*[\x{3400}-\x{9FFF}]|な[、,，…・]+\s*何)/u', $text)
            ? preg_replace('/^.[、,，…・]+\s*/u', '', $text) : '';
    }
}
