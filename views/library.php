<?php

/* The shelf. js/library.js puts the chapters of this browser on it. */

namespace MangaPeak;

?>
<div class="wrap">
  <h1><?= e(t('title.library')) ?></h1>
  <p class="lead"><?= e(t('lib.lead')) ?></p>
  <noscript><p class="card"><?= e(t('tr.noscript')) ?></p></noscript>
  <ul class="shelf" id="shelf"></ul>
  <div class="card empty" id="empty" hidden>
    <p><?= e(t('lib.empty')) ?></p>
    <a class="btn is-main" href="translate.php"><?= e(t('lib.new')) ?></a>
  </div>
</div>
