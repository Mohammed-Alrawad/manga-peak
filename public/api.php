<?php

/*
 * What the scripts ask PHP for. Everything comes and goes as JSON:
 *
 *   GET  api.php?words=ja        the known words and sounds of a language, for the reader in the browser
 *   POST api.php?do=translate    the texts of a page and their translation
 *   POST api.php?do=remember     lines that were put right by hand
 */

declare(strict_types=1);

namespace MangaPeak;

use InvalidArgumentException;

require __DIR__ . '/../src/bootstrap.php';

const MOST = 300000; // bytes in one question

Http::start();

if (in_array($_GET['words'] ?? '', Text::LANGS, true)) {
    Http::json(Words::known($_GET['words']), 200, 'public, max-age=86400');
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !Http::ours()) {
    Http::json(['error' => 'token'], 403);
}
$body = (string) file_get_contents('php://input', length: MOST + 1);
$in = strlen($body) > MOST ? null : json_decode($body, true, 16);
if (!is_array($in)) {
    Http::json(['error' => 'json'], 400);
}

$api = new Api(Http::store());
try {
    Http::json(match ($_GET['do'] ?? '') {
        'translate' => $api->translate($in),
        'remember' => $api->remember($in),
        default => throw new InvalidArgumentException('do'),
    });
} catch (InvalidArgumentException $e) {
    Http::json(['error' => $e->getMessage()], 400);
}
