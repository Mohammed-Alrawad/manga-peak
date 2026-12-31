<?php

declare(strict_types=1);

namespace MangaPeak;

/** What the reader has translated before. A line is found when it is written in another way or has a letter misread. */
final class Memory
{
    /** @var array<string, Shelf> */
    private array $shelves = [];

    /** @param list<array{src: string, source: string, target: string}> $lines the newest first */
    public function __construct(private array $lines)
    {
        foreach ($lines as $i => $line) {
            ($this->shelves[$line['src']] ??= new Shelf($line['src'], 'lines'))->add($line['source'], $i);
        }
    }

    /** @return array{source: string, target: string}|null */
    public function find(string $text, string $from): ?array
    {
        $shelf = $this->shelves[$from] ?? null;
        $i = $shelf?->get($text) ?? $shelf?->near($text, Dictionary::misread(...));
        return $i === null ? null : $this->lines[$i];
    }
}
