<?php

/* The workbench: pages come in, their texts are checked, and out comes the translated chapter. js/translate.js runs it. */

namespace MangaPeak;

?>
<div class="wrap">
  <h1><?= e(t('title.translate')) ?></h1>
  <noscript><p class="card"><?= e(t('tr.noscript')) ?></p></noscript>

  <form id="files" class="card">
    <label class="drop" id="drop">
      <input type="file" id="pick" accept=".jpg,.jpeg,.png,.webp,.pdf" multiple>
      <b><?= e(t('tr.drop')) ?></b>
      <span class="btn"><?= e(t('tr.pick')) ?></span>
      <small><?= e(t('tr.lead')) ?></small>
    </label>
    <p><button class="link" type="button" id="sample"><?= e(t('tr.sample')) ?></button></p>
    <ol class="thumbs" id="thumbs" hidden></ol>
    <div class="try">
      <label class="field is-wide"><span><?= e(t('tr.name')) ?></span><input id="title" maxlength="80" dir="auto" autocomplete="off"></label>
      <label class="field"><span><?= e(t('tr.number')) ?></span><input id="number" type="number" min="0" max="9999" step="any" value="1"></label>
      <label class="field"><span><?= e(t('from')) ?></span><?= options('src', ['ja', 'ko', 'zh', 'en', 'ar', 'any'], 'ja') ?></label>
      <label class="field"><span><?= e(t('to')) ?></span><?= options('tgt', Text::LANGS, lang()) ?></label>
    </div>
    <?php if (Ai::ready()): ?>
    <label class="tick"><input type="checkbox" id="ai" checked> <?= e(t('tr.ai')) ?></label>
    <?php endif ?>
    <button class="btn is-main is-large" id="scan" disabled><?= e(t('tr.scan')) ?></button>
  </form>

  <div class="work card" id="work" hidden>
    <p id="doing" role="status"></p>
    <progress id="part" max="1"></progress>
  </div>

  <section id="desk" hidden>
    <h2><?= e(t('tr.check')) ?></h2>
    <p class="lead" id="hint"><?= e(t('tr.help')) ?></p>
    <div class="bar">
      <div class="pager">
        <button class="btn" type="button" id="previous" aria-label="<?= e(t('js.previous')) ?>"><span class="arrow">‹</span></button>
        <output id="at"></output>
        <button class="btn" type="button" id="next" aria-label="<?= e(t('js.next')) ?>"><span class="arrow is-back">‹</span></button>
      </div>
      <div class="switch" id="view">
        <button type="button" value="raw" aria-pressed="true"><?= e(t('tr.original')) ?></button>
        <button type="button" value="done" aria-pressed="false" disabled><?= e(t('tr.translated')) ?></button>
      </div>
      <button class="btn" type="button" id="draw" aria-pressed="false"><?= e(t('tr.draw')) ?></button>
      <span class="gap"></span>
      <button class="btn" type="button" id="new"><?= e(t('tr.new')) ?></button>
      <button class="btn" type="button" id="zip" hidden><?= e(t('tr.zip')) ?></button>
      <button class="btn is-main" type="button" id="save" hidden><?= e(t('tr.save')) ?></button>
      <button class="btn is-main" type="button" id="go"><?= e(t('tr.go')) ?></button>
    </div>
    <div class="desk">
      <div class="paper" id="paper"><canvas></canvas><div id="boxes"></div></div>
      <ol class="texts" id="texts"></ol>
    </div>
  </section>
</div>
