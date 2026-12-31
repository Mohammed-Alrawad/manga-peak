<?php

declare(strict_types=1);

namespace MangaPeak;

/**
 * Gives every text box of a page its translation. No box is ever left out. Each line goes down this list until
 * something answers:
 *
 *   1. memory    lines the reader has translated before, also with a letter misread (Memory)
 *   2. name      a name from the list of the reader, alone or in a known line (Names)
 *   3. lines     whole lines of the dictionary; drawn sounds, everyday words, credits, chapter numbers (Dictionary, Words)
 *   4. compose   several known parts in one bubble, stutters, "three days later" (Composer, Rules)
 *   5. ai        the AI, when config.php names one (Ai)
 *   6. device    the engine in the browser. PHP cannot run it, so open lines go back to the page, and it asks once more
 *                with the answers of that engine
 *   7. gloss     up to three words, one by one, when no engine can be reached
 *      spell     short cries: their sound in the letters of the target language
 *      mark      "[translation: …]" around the original, so that it is seen
 *
 * The names count more than all of this but the memory: a ready answer without the names that stand in the line is
 * not taken, and the line goes on to an engine, whose answer gets them put in.
 */
final class Translator
{
    // Drawn sounds that people say themselves. The others tell what is heard ("a gasp", "a crash") and stand in no sentence.
    private const SAID = '/^(?:آ+[هخي]|أ(?:وه|وف|فف|خ)|أتشو|إهئ إهئ|هاه|ها(?:ها)+|هي(?:هي)+|هه+|همف|هم+|هيا+|واو|وا+ه|كح كح|تسك|تا دا|ش+|بس+ت?|مرحى)(?!\p{L})/u';

    /** Arabic and English are the two languages the small dictionaries lead to. */
    private bool $near;
    private int $side;

    /**
     * @param string $from the language chosen for the pages, which decides for text in Han characters only
     * @param string $mark "[translation: {text}]", in the language of the reader
     */
    public function __construct(private string $from, private string $to, private ?Names $names = null, private ?Memory $memory = null, private string $mark = '[translation: {text}]')
    {
        $this->near = in_array($to, ['ar', 'en'], true);
        $this->side = $to === 'ar' ? 0 : 1;
    }

    /**
     * What is known without an engine. Each box is a list of parts, because a line of credits has several: a part is
     * ['text' => …, 'by' => …], or a question for an engine: ['ask' => …, 'from' => …].
     *
     * @param list<array{text: string, kind: string}> $boxes a kind is "fx" for a drawn sound, all others are speech
     * @return list<array{kind: string, parts: list<array>}>
     */
    public function look(array $boxes): array
    {
        return array_map(function (array $box): array {
            [$bracket, $text] = Polish::unbox($box['text']);
            $is = $this->known($text, $box['kind']);
            return ['kind' => $bracket, 'parts' => isset($is['parts']) ? $is['parts'] : [$is]];
        }, $boxes);
    }

    /**
     * The open questions, by the language they are in.
     *
     * @return array<string, list<string>>
     */
    public static function open(array $boxes): array
    {
        $asked = [];
        foreach ($boxes as ['parts' => $parts]) {
            foreach ($parts as $part) {
                foreach ([$part['lead'] ?? [], $part] as $one) {
                    if (isset($one['ask']) && !isset($one['text'])) {
                        $asked[$one['from']][$one['ask']] = $one['ask'];
                    }
                }
            }
        }
        return array_map('array_values', $asked);
    }

    /**
     * Puts answers into the open parts.
     *
     * @param callable(string, string): string $answer the answer to a line in a language, or ''
     * @param string $by "ai" or "device"
     * @param array<string, string> $alone how the engine writes names by themselves
     */
    public function take(array $boxes, callable $answer, string $by, array $alone = []): array
    {
        $fill = function (array $part) use ($answer, $by, $alone): array {
            if (!isset($part['ask']) || isset($part['text'])) {
                return $part;
            }
            $said = $answer($part['ask'], $part['from']);
            if ($said !== '' && $this->names) {
                $said = $this->names->fix($said, $part['ask'], $part['from'], $alone);
            }
            $text = $said === '' ? '' : Polish::answer($said, $part['ask'], $part['from'], $this->to);
            return $text === '' ? $part : ['text' => $text, 'by' => $by] + $part;
        };
        return self::each($boxes, $fill);
    }

    /** "Maria, run!" without the AI: the likely form is better than what an engine makes of it. */
    public function guess(array $boxes): array
    {
        return self::each($boxes, fn (array $part): array => isset($part['text']) || isset($part['by']) || isset($part['name']) ? $part : ($this->compose($part['ask'], $part['from'], true) ?? []) + $part);
    }

    /** The last resort for lines that no dictionary and no engine could translate. */
    public function settle(array $boxes): array
    {
        return self::each($boxes, fn (array $part): array => isset($part['text']) ? $part : $this->anyway($part) + $part);
    }

    private function anyway(array $part): array
    {
        ['ask' => $text, 'from' => $from] = $part;
        if (isset($part['by'])) {
            return ['text' => Polish::tidy($text, $this->to)]; // a label, which is in English at least
        }
        $words = isset($part['name']) ? '' : Words::gloss($text, $from, $this->to);
        if ($words !== '') {
            return ['text' => Polish::tidy($words, $this->to), 'by' => 'gloss'];
        }
        // Short cries and stutters ("W-") have no meaning to translate, only a sound.
        if (!preg_match(Text::HAN, $text) && preg_match_all('/\p{L}/u', $text) <= (preg_match(Text::LATIN, $text) ? 2 : 3)) {
            return ['text' => Spelling::write($text, $this->to), 'by' => 'spell'];
        }
        return $this->marked($text);
    }

    /**
     * Every box as one text, or null for those with an open part.
     *
     * @return list<array{text: string, by: string}|null>
     */
    public function lines(array $boxes): array
    {
        return array_map(function (array $box): ?array {
            $out = [];
            foreach ($box['parts'] as $part) {
                if (!isset($part['text']) || (isset($part['lead']) && !isset($part['lead']['text']))) {
                    return null;
                }
                $out[] = isset($part['lead']) ? "{$part['lead']['text']}: {$part['text']}" : $part['text'];
                $by = $part['by'];
            }
            $text = implode(' – ', $out);
            return ['text' => $box['kind'] !== '' && $by !== 'mark' ? Polish::box($text, $box['kind'], $this->to) : $text, 'by' => $by];
        }, $boxes);
    }

    private static function each(array $boxes, callable $work): array
    {
        foreach ($boxes as &$box) {
            foreach ($box['parts'] as &$part) {
                $part = $work($part);
                if (isset($part['lead'])) {
                    $part['lead'] = $work($part['lead']);
                }
            }
            unset($part);
        }
        return $boxes;
    }

    private function marked(string $text): array
    {
        return ['text' => str_replace('{text}', $text, $this->mark), 'by' => 'mark'];
    }

    private function known(string $text, string $kind): array
    {
        $text = trim($text);
        if ($text === '') {
            return $this->marked('…');
        }
        $from = Text::script($text, $this->from);
        if ($from === '' || $from === $this->to) {
            return ['text' => Polish::tidy($text, $this->to), 'by' => 'same']; // only marks or digits, or already in that language
        }
        $kept = $this->memory?->find($text, $from);
        if ($kept) {
            return ['text' => Polish::fit($kept['target'], $kept['source'], $text, $this->to), 'by' => 'memory'];
        }

        $to = $this->to;
        $must = array_column($this->names?->pairs([$text], $from) ?? [], 1);
        // An answer in the marks of this box. None when a name in the line is missing in it.
        $say = static fn (?string $said, string $by, bool $asks = false): ?array => $said && self::holds($said, $must) ? ['text' => Polish::finish($said, $text, $to, $asks), 'by' => $by] : null;
        $row = static fn (?array $is, string $by): ?array => $is ? $say($is['text'], $by, $is['asks']) : null;
        $small = fn (?array $word): ?string => $word && $this->near ? $word[$this->side] : null;

        $named = $this->names?->known($text, $from) ?? '';
        $word = static fn (): ?array => $row(Dictionary::word($text, $from, $to), 'word') ?? $say($small(Words::phrase($text, $from)), 'word');
        $is = $say($named, 'name', str_ends_with($named, '؟')) ?? ($kind === 'title' ? $word() : null) ?? $row(Dictionary::line($text, $from, $to), 'lines');
        if ($is) {
            return $is;
        }
        $credits = Words::labels($text, $from);
        if ($credits) {
            return ['parts' => array_map(fn (array $label): array => $this->credit($label, $from), $credits)];
        }

        $drawn = $kind === 'fx';
        $old = $drawn || Words::isSound($text, $from) ? Words::sound($text, $from) : null;
        // Engines make nonsense of sounds, so one that is only known in Arabic and English stays English elsewhere.
        $sound = fn (): ?array => $row(Dictionary::sound($text, $from, $to, $drawn), 'sound') ?? $say($old[$this->side] ?? null, 'sound');
        // "Captain!" speaks to him, "Captain" on a sign does not.
        $called = !$drawn && $this->near && preg_match('/[!！?？…‥]|\.\./u', $text) ? Rules::call($text, $from, $to, alone: true) : '';
        $is = ($drawn || self::cries($text, $from) ? $sound() : null) ?? $say($called, 'compose') ?? $word() ?? ($drawn ? null : $sound());
        if ($is) {
            return $is;
        }
        if ($drawn && $from !== 'en' && !preg_match(Text::HAN, $text)) {
            return ['text' => Spelling::write($text, $to), 'by' => 'spell'];
        }
        return $this->compose($text, $from) ?? ['ask' => $text, 'from' => $from];
    }

    /** One label of a line of credits, with what stands behind it. */
    private function credit(array $label, string $from): array
    {
        // The labels are in Arabic and English. For other languages an engine is asked for the English word.
        $lead = $this->near ? ['text' => $label[$this->to], 'by' => 'word'] : ['ask' => $label['en'], 'from' => 'en', 'by' => 'word'];
        if ($label['rest'] === '') {
            return $lead;
        }
        // The title of a chapter is a line like any other: 約束 is "a promise" there, not "promise me". The names of people go straight to an engine.
        $title = isset($label['title']) && !Words::labels($label['rest'], $from);
        return ($title ? $this->known($label['rest'], 'title') : ['ask' => $label['rest'], 'from' => $from, 'name' => true]) + ['lead' => $lead];
    }

    private function compose(string $text, string $from, bool $guess = false): ?array
    {
        $composer = new Composer(
            $from,
            $this->to,
            fn (string $part, bool $alone): string => ($this->names?->known($part, $from) ?? '') ?: $this->piece($part, $alone, $from),
            $this->names ? fn (string $part): string => $this->names->person($part, $from) : null,
            $guess,
        );
        $made = $composer->line($text);
        return $made !== '' && self::holds($made, array_column($this->names?->pairs([$text], $from) ?? [], 1)) ? ['text' => Polish::tidy($made, $this->to), 'by' => 'compose'] : null;
    }

    /** One part of a line, for the composer: exact finds only. `alone` leaves out words that say nothing by themselves. */
    private function piece(string $part, bool $alone, string $from): string
    {
        $sound = function () use ($part, $from): ?array {
            $is = Dictionary::sound($part, $from, $this->to);
            return $is && ($this->to !== 'ar' || preg_match(self::SAID, $is['ar'])) ? $is : null;
        };
        $row = (self::cries($part, $from) ? $sound() : null) ?? Dictionary::line($part, $from, $this->to, true) ?? ($alone ? null : Dictionary::word($part, $from, $this->to)) ?? $sound();
        if ($row) {
            return Rules::bald($row['text']) . ($row['asks'] ? '?' : '');
        }
        if (!$this->near) {
            return '';
        }
        $word = $alone ? Words::saying($part, $from) : Words::phrase($part, $from);
        if ($word) {
            return $word[$this->side];
        }
        $cry = Words::sound($part, $from);
        return $cry && ($this->to !== 'ar' || preg_match(self::SAID, $cry[0])) ? $cry[$this->side] : '';
    }

    /** An Arabic cry: آخ is "ugh", while أخ is "brother", and آي "ouch", while أي is "which". */
    private static function cries(string $text, string $from): bool
    {
        return $from === 'ar' && preg_match('/^\P{L}*آ+\p{L}?\P{L}*$/uD', $text) === 1;
    }

    /** @param list<string> $names */
    private static function holds(string $text, array $names): bool
    {
        foreach ($names as $name) {
            if (!str_contains($text, $name)) {
                return false;
            }
        }
        return true;
    }
}
