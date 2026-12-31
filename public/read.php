<?php

/* One chapter, page after page. Its pages come from the browser as well, see js/read.js. */

declare(strict_types=1);

namespace MangaPeak;

require __DIR__ . '/../src/bootstrap.php';

Http::start();
show('read', ['scripts' => ['config', 'store', 'chapters', 'typeset', 'read']]);
