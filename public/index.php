<?php

/* The first page: what MangaPeak does, and a line to try. The form is answered here, without any script. */

declare(strict_types=1);

namespace MangaPeak;

require __DIR__ . '/../src/bootstrap.php';

Http::start();

$line = trim(Text::plain($_GET['line'] ?? '', 200));
$from = in_array($_GET['from'] ?? '', Text::LANGS, true) ? $_GET['from'] : 'ja';
$to = in_array($_GET['to'] ?? '', Text::LANGS, true) ? $_GET['to'] : lang();
$answer = null;
if ($line !== '' && $from !== $to) {
    $store = Http::store();
    $translator = new Translator($from, $to, $to === 'ar' ? new Names($store->all('name')) : null, new Memory($store->all('line', $to)), t('mark'));
    [$answer] = $translator->lines($translator->guess($translator->look([['text' => $line, 'kind' => 'say']])));
}

show('home', compact('line', 'from', 'to', 'answer'));
