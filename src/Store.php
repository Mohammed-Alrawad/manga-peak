<?php

declare(strict_types=1);

namespace MangaPeak;

use PDO;

/**
 * What one reader keeps on the server: names of characters and lines they have translated. It is one SQLite file in
 * var/, outside of the folder that the web can see. There are no accounts: a reader is known by a random cookie, and
 * only the fingerprint of that cookie stands in the file. Pictures and chapters never come here.
 */
final class Store
{
    /** How many rows each list may have. */
    public const MOST = ['name' => 3000, 'line' => 5000];

    private PDO $db;

    public function __construct(private string $owner, ?string $file = null)
    {
        $file ??= ROOT . '/var/mangapeak.sqlite';
        if ($file !== ':memory:' && !is_dir(dirname($file))) {
            mkdir(dirname($file), 0770, true);
        }
        $this->db = new PDO("sqlite:$file", options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $this->db->exec('PRAGMA busy_timeout = 4000');
        $this->db->exec('PRAGMA journal_mode = WAL');
        $this->db->exec('CREATE TABLE IF NOT EXISTS entries (
            id INTEGER PRIMARY KEY, owner TEXT NOT NULL, list TEXT NOT NULL, src TEXT NOT NULL, tgt TEXT NOT NULL,
            source TEXT NOT NULL, target TEXT NOT NULL, norm TEXT NOT NULL, changed INTEGER NOT NULL,
            UNIQUE (owner, list, src, tgt, norm))');
        $this->db->exec('CREATE TABLE IF NOT EXISTS asked (day TEXT NOT NULL, owner TEXT NOT NULL, lines INTEGER NOT NULL, PRIMARY KEY (day, owner))');
    }

    /** @return list<array{id: int, src: string, tgt: string, source: string, target: string}> the newest first */
    public function all(string $list, string $tgt = ''): array
    {
        $q = $this->db->prepare('SELECT id, src, tgt, source, target FROM entries WHERE owner = ? AND list = ?' . ($tgt === '' ? '' : ' AND tgt = ?') . ' ORDER BY changed DESC, id DESC');
        $q->execute([$this->owner, $list, ...($tgt === '' ? [] : [$tgt])]);
        return $q->fetchAll();
    }

    /**
     * Puts rows into a list. One that is there already gets the new translation.
     *
     * @param list<array{src: string, tgt?: string, source: string, target: string}> $rows
     * @return bool false when the list is full, and then nothing is kept
     */
    public function save(string $list, array $rows): bool
    {
        $this->db->beginTransaction();
        $q = $this->db->prepare('INSERT INTO entries (owner, list, src, tgt, source, target, norm, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (owner, list, src, tgt, norm) DO UPDATE SET source = excluded.source, target = excluded.target, changed = excluded.changed');
        foreach ($rows as $row) {
            $q->execute([$this->owner, $list, $row['src'], $row['tgt'] ?? 'ar', $row['source'], $row['target'], Text::key($row['source']), time()]);
        }
        $count = $this->db->prepare('SELECT COUNT(*) FROM entries WHERE owner = ? AND list = ?');
        $count->execute([$this->owner, $list]);
        if ($count->fetchColumn() > self::MOST[$list]) {
            $this->db->rollBack();
            return false;
        }
        $this->db->commit();
        return true;
    }

    public function remove(string $list, int $id): void
    {
        $this->db->prepare('DELETE FROM entries WHERE owner = ? AND list = ? AND id = ?')->execute([$this->owner, $list, $id]);
    }

    /**
     * Counts lines for the AI. False when they would go over the limit of this reader, or of all readers together, for
     * today. Then nothing is counted.
     */
    public function spend(int $lines, int $each, int $all): bool
    {
        $day = gmdate('Y-m-d');
        $this->db->exec('BEGIN IMMEDIATE'); // two requests at once must not both see the last free lines
        $this->db->prepare('DELETE FROM asked WHERE day < ?')->execute([$day]);
        $q = $this->db->prepare('SELECT COALESCE(SUM(lines), 0) AS all_lines, COALESCE(SUM(CASE WHEN owner = ? THEN lines END), 0) AS mine FROM asked WHERE day = ?');
        $q->execute([$this->owner, $day]);
        $used = $q->fetch();
        $free = $used['mine'] + $lines <= $each && $used['all_lines'] + $lines <= $all;
        if ($free) {
            $this->db->prepare('INSERT INTO asked (day, owner, lines) VALUES (?, ?, ?) ON CONFLICT (day, owner) DO UPDATE SET lines = lines + excluded.lines')->execute([$day, $this->owner, $lines]);
        }
        $this->db->exec('COMMIT');
        return $free;
    }
}
