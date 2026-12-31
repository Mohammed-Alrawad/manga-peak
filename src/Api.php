<?php

declare(strict_types=1);

namespace MangaPeak;

use InvalidArgumentException;
use Throwable;

/** What the scripts of the pages ask for: translations of the texts on a page, and lines to be remembered. */
final class Api
{
    private const BOXES = 60;
    private const LETTERS = 12000;

    public function __construct(private Store $store)
    {
    }

    /**
     * Translates the texts of a page, in two rounds. The first one answers what the dictionary, the rules and the AI know.
     * "ask" holds the lines that are left, by their language. The page has them translated by the engine in the browser and
     * comes back with these boxes and "answers", and then every box gets its text.
     *
     * @param array $in from, to, boxes: [{text, kind}], before: [[line, translation]], ai: bool, answers: {language: {line: translation}}
     * @return array{lines: list<array{text: string, by: string}|null>, ask: object, trouble: string}
     */
    public function translate(array $in): array
    {
        $from = self::lang($in, 'from', ['any', ...Text::LANGS]);
        $to = self::lang($in, 'to', array_diff(Text::LANGS, [$from]));
        $boxes = self::boxes($in['boxes'] ?? null);
        $answers = is_array($in['answers'] ?? null) ? array_filter($in['answers'], 'is_array') : null;

        $names = $to === 'ar' ? new Names($this->store->all('name')) : null;
        $translator = new Translator($from, $to, $names, new Memory($this->store->all('line', $to)), t('mark'));
        $page = $translator->look($boxes);
        $trouble = '';
        if ($answers === null && !empty($in['ai'])) {
            [$page, $trouble] = $this->smart($translator, $page, $to, $names, self::pairs($in['before'] ?? null));
        }
        $page = $translator->guess($page);
        if ($answers !== null) {
            $said = static fn (string $line, string $lang): string => Text::plain($answers[$lang][self::question($line, $lang, $names)] ?? '', 1200);
            $alone = array_map(static fn (mixed $text): string => Text::plain($text, 200), array_merge(...array_values($answers)));
            $page = $translator->settle($translator->take($page, $said, 'device', $alone));
        }
        $lines = $translator->lines($page);
        $open = Translator::open(array_filter($page, static fn (int $i): bool => $lines[$i] === null, ARRAY_FILTER_USE_KEY));
        return ['lines' => $lines, 'ask' => (object) self::questions($open, $names), 'trouble' => $trouble];
    }

    /** Keeps lines that the reader has put right by hand: {from, to, lines: [[line, translation]]}. */
    public function remember(array $in): array
    {
        [$from, $to] = [self::lang($in, 'from', ['any', ...Text::LANGS]), self::lang($in, 'to', Text::LANGS)];
        $rows = [];
        foreach (array_slice(is_array($in['lines'] ?? null) ? $in['lines'] : [], 0, 200) as $pair) {
            [$source, $target] = [trim(Text::plain($pair[0] ?? '')), trim(Text::plain($pair[1] ?? ''))];
            $src = Text::script($source, $from);
            if ($src !== '' && $src !== $to && Text::key($source) !== '' && Text::key($target) !== '') {
                $rows[] = ['src' => $src, 'tgt' => $to, 'source' => $source, 'target' => $target];
            }
        }
        return ['kept' => $rows && $this->store->save('line', $rows) ? count($rows) : 0];
    }

    /** The open lines of a page from the AI, as far as the limits of the day allow. @return array{0: array, 1: string} */
    private function smart(Translator $translator, array $page, string $to, ?Names $names, array $before): array
    {
        if (!Ai::ready()) {
            return [$page, 'off'];
        }
        foreach (Translator::open($page) as $lang => $lines) {
            foreach (array_chunk($lines, Ai::MOST) as $part) {
                if (!$this->store->spend(count($part), (int) config('ai.lines_each', 300), (int) config('ai.lines_all', 3000))) {
                    return [$page, 'limit'];
                }
                try {
                    $said = Ai::translate($lang, $to, $part, $names?->pairs($part, $lang) ?? [], $before);
                } catch (Throwable $e) {
                    error_log('MangaPeak: ' . $e->getMessage());
                    $this->store->spend(-count($part), PHP_INT_MAX, PHP_INT_MAX); // these lines were not translated, so they do not count
                    return [$page, 'busy']; // the page goes on without the AI
                }
                $page = $translator->take($page, static fn (string $line): string => $said[$line] ?? '', 'ai');
                $before = array_slice([...$before, ...array_map(null, array_keys($said), array_values($said))], -8);
            }
        }
        return [$page, ''];
    }

    /**
     * The questions for the engine in the browser. It is asked for each name alone as well: how it writes one by itself
     * tells where that name is in its answers.
     */
    private static function questions(array $open, ?Names $names): array
    {
        foreach ($open as $lang => $lines) {
            $ask = [];
            foreach ($lines as $line) {
                array_push($ask, self::question($line, $lang, $names), ...($names?->toAsk($line, $lang) ?? []));
            }
            $open[$lang] = array_values(array_unique($ask));
        }
        return $open;
    }

    /**
     * A line as the engine in the browser gets it: the names in Latin letters, and nothing all in capitals, as comics are
     * lettered. It gets most of those lines wrong: "THE KING IS DEAD." became «مات المال», the money.
     */
    private static function question(string $line, string $lang, ?Names $names): string
    {
        $asked = Text::calm($names ? $names->latin($line, $lang) : $line);
        foreach ($names?->toAsk($line, $lang) ?? [] as $name) {
            $asked = preg_replace_callback('/\b' . preg_quote($name, '/') . '\b/iu', static fn (): string => $name, $asked);
        }
        return $asked;
    }

    private static function lang(array $in, string $field, array $allowed): string
    {
        return in_array($in[$field] ?? null, $allowed, true) ? $in[$field] : throw new InvalidArgumentException($field);
    }

    /** @return list<array{text: string, kind: string}> */
    private static function boxes(mixed $boxes): array
    {
        if (!is_array($boxes) || !$boxes || count($boxes) > self::BOXES) {
            throw new InvalidArgumentException('boxes');
        }
        $clean = array_map(static fn (mixed $box): array => ['text' => Text::plain($box['text'] ?? ''), 'kind' => ($box['kind'] ?? '') === 'fx' ? 'fx' : 'say'], array_values($boxes));
        if (mb_strlen(implode('', array_column($clean, 'text'))) > self::LETTERS) {
            throw new InvalidArgumentException('boxes');
        }
        return $clean;
    }

    /** @return list<array{0: string, 1: string}> the last lines before these, with their translation */
    private static function pairs(mixed $pairs): array
    {
        $good = array_filter(is_array($pairs) ? $pairs : [], static fn (mixed $p): bool => is_array($p) && is_string($p[0] ?? null) && is_string($p[1] ?? null));
        return array_map(static fn (array $p): array => [Text::plain($p[0]), Text::plain($p[1])], array_slice(array_values($good), -8));
    }
}
