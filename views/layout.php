<?php

/* The frame of every page. show() in src/bootstrap.php puts the view into $content. */

namespace MangaPeak;

$other = lang() === 'ar' ? 'en' : 'ar';
$link = static fn (string $page): string => "href=\"$page.php\"" . ($page === $view ? ' aria-current="page"' : '');
?>
<!DOCTYPE html>
<html lang="<?= lang() ?>" dir="<?= lang() === 'ar' ? 'rtl' : 'ltr' ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= e(t("title.$view")) ?></title>
<meta name="description" content="<?= e(t('about')) ?>">
<link rel="icon" href="images/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400..900&family=Inter:wght@400..900&display=swap">
<link rel="stylesheet" href="<?= asset('css/site.css') ?>">
</head>
<body class="page-<?= $view ?>">
<a class="skip" href="#main"><?= e(t('nav.skip')) ?></a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="index.php"><img src="images/logo.svg" alt="" width="34" height="34"><b>MangaPeak</b></a>
    <nav aria-label="<?= e(t('nav.menu')) ?>">
      <a <?= $link('translate') ?>><?= e(t('nav.translate')) ?></a>
      <a <?= $link('library') ?>><?= e(t('nav.library')) ?></a>
      <a <?= $link('names') ?>><?= e(t('nav.names')) ?></a>
    </nav>
    <a class="other" lang="<?= $other ?>" href="?<?= e(http_build_query(['lang' => $other] + $_GET)) ?>"><?= e(t('nav.other')) ?></a>
  </div>
</header>
<main id="main">
<?= $content ?>
</main>
<footer class="foot"><div class="wrap"><?= e(t('foot')) ?></div></footer>
<div id="toasts" role="status"></div>
<?php if (isset($scripts)): ?>
<script type="application/json" id="site"><?= json_encode(['lang' => lang(), 'token' => $token, 'ai' => Ai::ready(), 'texts' => texts('js.')], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<?php foreach (['core', ...$scripts] as $script): ?>
<script defer src="<?= asset("js/$script.js") ?>"></script>
<?php endforeach ?>
<?php endif ?>
</body>
</html>
