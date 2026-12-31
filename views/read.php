<?php

/* The reader. js/read.js draws the pages when they are about to be seen. */

namespace MangaPeak;

?>
<div class="reader">
  <div class="bar wrap">
    <a class="btn" href="library.php"><?= e(t('read.back')) ?></a>
    <h1 id="title" dir="auto"></h1>
    <label class="tick"><input type="checkbox" id="raw"> <?= e(t('read.original')) ?></label>
  </div>
  <noscript><p class="card"><?= e(t('tr.noscript')) ?></p></noscript>
  <p class="card empty" id="gone" hidden><?= e(t('read.gone')) ?></p>
  <div id="pages"></div>
  <nav class="bar wrap" id="turn"></nav>
</div>
