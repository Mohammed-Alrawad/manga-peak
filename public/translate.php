<?php

/* The workbench. Pictures stay in the browser, so nearly all of this page is made by js/. PHP translates the texts, see api.php. */

declare(strict_types=1);

namespace MangaPeak;

require __DIR__ . '/../src/bootstrap.php';

Http::start();
show('translate', ['scripts' => ['config', 'words', 'store', 'chapters', 'typeset', 'zip', 'files', 'models', 'reader', 'bench', 'detect', 'heal', 'letter', 'pairs', 'translator', 'ask', 'pipeline', 'desk', 'translate']]);
