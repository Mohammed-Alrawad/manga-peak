<?php

/* The chapters of the reader. They are kept in the browser, so js/library.js fills in the list. */

declare(strict_types=1);

namespace MangaPeak;

require __DIR__ . '/../src/bootstrap.php';

Http::start();
show('library', ['scripts' => ['config', 'store', 'chapters', 'typeset', 'zip', 'library']]);
