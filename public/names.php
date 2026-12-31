<?php

/* The names of characters. Rows are shown first and saved only when the reader has looked at them. */

declare(strict_types=1);

namespace MangaPeak;

require __DIR__ . '/../src/bootstrap.php';

Http::start();

$field = static fn (string $name): string => trim(Text::plain($_POST[$name] ?? '', 200));
[$latin, $own, $arabic] = [$field('latin'), $field('own'), $field('arabic')];
$notes = ['saved' => t('names.saved'), 'removed' => t('names.removed'), 'bad' => t('names.bad'), 'full' => t('names.full', ['most' => Store::MOST['name']])];
$note = is_string($_GET['note'] ?? null) ? $notes[$_GET['note']] ?? '' : '';
$rows = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $store = Http::store();
    if (!Http::ours()) {
        $note = t('error.old');
    } elseif (isset($_POST['remove'])) {
        $store->remove('name', (int) $_POST['remove']);
        Http::go('names.php?note=removed');
    } elseif (is_array($_POST['rows'] ?? null)) {
        $read = static fn (mixed $row): ?array => is_array($row) ? NameParts::row(Text::plain($row['src'] ?? ''), Text::plain($row['source'] ?? ''), Text::plain($row['target'] ?? '')) : null;
        $good = NameParts::single(array_map($read, array_slice($_POST['rows'], 0, 20)));
        Http::go('names.php?note=' . (!$good ? 'bad' : ($store->save('name', $good) ? 'saved' : 'full')));
    } else {
        $lang = Text::script($own);
        $arabic = $arabic ?: ($latin !== '' ? NameParts::byEar($latin) : Spelling::write($own, 'ar'));
        // A name in Chinese characters cannot be spelled by ear, and then nothing Arabic comes out.
        $rows = preg_match(Text::ARABIC, $arabic) ? NameParts::rows(preg_split('/\s+/', $latin, -1, PREG_SPLIT_NO_EMPTY), $own, $lang, $arabic) : [];
        $note = $rows ? '' : t('names.bad');
    }
}

show('names', compact('latin', 'own', 'arabic', 'note', 'rows') + ['saved' => Http::store()->all('name')]);
