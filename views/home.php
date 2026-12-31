<?php

/* @var string $line, $from, $to   what was typed into the form
 * @var array|null $answer         its translation, null when the dictionary does not know it */

namespace MangaPeak;

?>
<section class="hero wrap">
  <div>
    <h1><?= t('home.head') ?></h1>
    <p class="lead"><?= e(t('home.lead')) ?></p>
    <a class="btn is-main is-large" href="translate.php"><?= e(t('home.start')) ?></a>
  </div>
  <figure class="pair">
    <img src="images/before.png" alt="" width="540" height="750">
    <img src="images/after.png" alt="<?= e(t('home.sample')) ?>" width="540" height="750">
  </figure>
</section>

<section class="wrap">
  <h2><?= e(t('home.how')) ?></h2>
  <ol class="steps">
    <?php foreach (['step1', 'step2', 'step3', 'step4'] as $step): ?>
    <li class="card">
      <h3><?= e(t("home.$step")) ?></h3>
      <p><?= e(t("home.$step.text")) ?></p>
    </li>
    <?php endforeach ?>
  </ol>
</section>

<section class="wrap" id="try">
  <h2><?= e(t('home.try')) ?></h2>
  <p class="lead"><?= e(t('home.try.text')) ?></p>
  <form class="card try" action="index.php#try">
    <label class="field is-wide"><span><?= e(t('home.line')) ?></span>
      <input name="line" value="<?= e($line) ?>" placeholder="待って！" maxlength="200" dir="auto" required></label>
    <label class="field"><span><?= e(t('from')) ?></span><?= options('from', ['ja', 'ko', 'zh', 'en', 'ar'], $from) ?></label>
    <label class="field"><span><?= e(t('to')) ?></span><?= options('to', Text::LANGS, $to) ?></label>
    <button class="btn is-main"><?= e(t('home.go')) ?></button>
    <?php if ($line !== ''): ?>
    <output class="is-wide">
      <?php if ($answer): ?>
      <b lang="<?= $to ?>" dir="auto"><?= e($answer['text']) ?></b>
      <small><?= e(t("by.{$answer['by']}")) ?></small>
      <?php else: ?>
      <?= e(t($from === $to ? 'home.same' : 'home.unknown')) ?>
      <?php endif ?>
    </output>
    <?php endif ?>
  </form>
</section>
