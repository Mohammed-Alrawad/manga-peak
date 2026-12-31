<?php

/* @var string $latin, $own, $arabic   what was typed into the form
 * @var string $note                   what has happened, or what is wrong
 * @var list<array> $rows              rows to be looked at before they are saved
 * @var list<array> $saved             the names of this reader */

namespace MangaPeak;

$token = '<input type="hidden" name="token" value="' . Http::token() . '">';
?>
<div class="wrap">
  <h1><?= e(t('title.names')) ?></h1>
  <p class="lead"><?= e(t('names.lead')) ?></p>
  <?php if ($note !== ''): ?>
  <p class="card note" role="status"><?= e($note) ?></p>
  <?php endif ?>

  <form method="post" action="names.php" class="card try is-three">
    <?= $token ?>
    <?php foreach (['latin' => [$latin, 'Zoro Roronoa', 'ltr'], 'own' => [$own, 'ロロノア・ゾロ', 'auto'], 'arabic' => [$arabic, 'زورو رورونوا', 'rtl']] as $name => [$value, $example, $dir]): ?>
    <label class="field"><span><?= e(t("names.$name")) ?></span>
      <input name="<?= $name ?>" value="<?= e($value) ?>" placeholder="<?= e($example) ?>" maxlength="80" dir="<?= $dir ?>" autocomplete="off">
      <small><?= e(t("names.$name.hint")) ?></small></label>
    <?php endforeach ?>
    <button class="btn is-main"><?= e(t('names.show')) ?></button>
  </form>

  <?php if ($rows): ?>
  <form method="post" action="names.php" class="card">
    <?= $token ?>
    <h2><?= e(t('names.check')) ?></h2>
    <table>
      <tr><th><?= e(t('names.lang')) ?></th><th><?= e(t('names.in')) ?></th><th><?= e(t('names.out')) ?></th></tr>
      <?php foreach ($rows as $i => $row): ?>
      <tr>
        <td><?= e(t("lang.{$row['src']}")) ?><input type="hidden" name="rows[<?= $i ?>][src]" value="<?= e($row['src']) ?>"></td>
        <td><input name="rows[<?= $i ?>][source]" value="<?= e($row['source']) ?>" maxlength="80" dir="auto" aria-label="<?= e(t('names.in')) ?>"></td>
        <td><input name="rows[<?= $i ?>][target]" value="<?= e($row['target']) ?>" maxlength="80" dir="rtl" aria-label="<?= e(t('names.out')) ?>"></td>
      </tr>
      <?php endforeach ?>
    </table>
    <button class="btn is-main"><?= e(t('names.save')) ?></button>
  </form>
  <?php endif ?>

  <h2><?= e(t('names.all')) ?></h2>
  <?php if (!$saved): ?>
  <p class="card empty"><?= e(t('names.none')) ?></p>
  <?php else: ?>
  <form method="post" action="names.php" class="card">
    <?= $token ?>
    <table>
      <tr><th><?= e(t('names.lang')) ?></th><th><?= e(t('names.in')) ?></th><th><?= e(t('names.out')) ?></th><th></th></tr>
      <?php foreach ($saved as $row): ?>
      <tr>
        <td><?= e(t("lang.{$row['src']}")) ?></td>
        <td dir="auto"><?= e($row['source']) ?></td>
        <td dir="rtl"><?= e($row['target']) ?></td>
        <td><button class="link" name="remove" value="<?= (int) $row['id'] ?>"><?= e(t('names.remove')) ?></button></td>
      </tr>
      <?php endforeach ?>
    </table>
  </form>
  <?php endif ?>
</div>
