<?php

/*
 * The tests of everything that PHP does:
 *
 *     php tests/run.php
 *
 * First come the lines of lines.php. The first MangaPeak is written in JavaScript, and this version has to translate
 * them in the same words. After that come the parts around it: names, remembered lines, storage, the AI and the texts.
 */

declare(strict_types=1);

namespace MangaPeak;

use InvalidArgumentException;

require __DIR__ . '/../src/bootstrap.php';

$checks = 0;
$wrong = 0;
$same = static function (string $what, mixed $is, mixed $want) use (&$checks, &$wrong): void {
    $checks++;
    if ($is !== $want) {
        $wrong++;
        $show = static fn (mixed $v): string => json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        echo "wrong: $what\n    is   {$show($is)}\n    want {$show($want)}\n";
    }
};
/** Translates lines without any engine: [text, …]. "fx:" in front of a line makes it a drawn sound. */
$translate = static function (string $from, string $to, array $lines, ?Names $names = null, ?Memory $memory = null): array {
    $translator = new Translator($from, $to, $names, $memory, '[{text}]');
    $boxes = array_map(static fn (string $line): array => str_starts_with($line, 'fx:') ? ['text' => substr($line, 3), 'kind' => 'fx'] : ['text' => $line, 'kind' => 'say'], $lines);
    return array_column($translator->lines($translator->settle($translator->guess($translator->look($boxes)))), 'text');
};

// The same words as the first MangaPeak.
foreach (require __DIR__ . '/lines.php' as $pair => $lines) {
    [$from, $to] = explode('>', $pair);
    foreach ($translate($from, $to, array_map('strval', array_keys($lines))) as $i => $is) {
        $line = array_keys($lines)[$i];
        $same("$pair  $line", $is, $lines[$line]);
    }
}

// Letters and languages.
$same('capital letters', Text::calm('WAIT... AM I LATE?'), 'Wait... Am I late?');
$same('a line in small letters stays', Text::calm('Tell Kaito.'), 'Tell Kaito.');
$same('hidden marks go', Text::plain("a\u{202E}b\u{0000}c"), 'ab c');
$same('five languages', array_map(static fn (string $s): string => Text::script($s), ['wait', 'انتظر', '待って', '기다려', '等等', '?!']), ['en', 'ar', 'ja', 'ko', 'zh', '']);
$same('every alef looks the same', Text::key('أَنْتَ!'), Text::key('انت'));

// Names stay as the reader wants them, whatever an engine makes of them.
$names = new Names([['src' => 'en', 'source' => 'Kaito', 'target' => 'كايتو'], ['src' => 'ja', 'source' => 'カイト', 'target' => 'كايتو']]);
$same('a name alone', $translate('ja', 'ar', ['カイト！'], $names), ['كايتو!']);
$same('a name after a known line', $translate('en', 'ar', ['WAIT, KAITO!'], $names), ['انتظر يا كايتو!']);
$same('a name that an engine spells in its own way', $names->fix('أين كاييتو الآن؟', 'Where is Kaito now?', 'en', ['Kaito' => 'كاييتو']), 'أين كايتو الآن؟');
$same('a name in the letters of its language', $names->latin('カイトはどこだ', 'ja'), 'Kaitoはどこだ');

// Lines that the reader has put right before.
$memory = new Memory([['src' => 'en', 'source' => 'The moon is red.', 'target' => 'القمر أحمر الليلة']]);
$same('a remembered line in other marks', $translate('en', 'ar', ['THE MOON IS RED!'], null, $memory), ['القمر أحمر الليلة!']);

// Storage: one list for every reader, and no more than it may hold.
$store = new Store('one', ':memory:');
$row = ['src' => 'en', 'source' => 'Kaito', 'target' => 'كايتو'];
$same('a name is saved', [$store->save('name', [$row]), count($store->all('name'))], [true, 1]);
$store->save('name', [['target' => 'كايتوه'] + $row]);
$same('the same name again changes it', array_column($store->all('name'), 'target'), ['كايتوه']);
$many = array_map(static fn (int $i): array => ['source' => "Name $i"] + $row, range(1, Store::MOST['name']));
$same('a full list keeps nothing', [$store->save('name', $many), count($store->all('name'))], [false, 1]);
$store->remove('name', $store->all('name')[0]['id']);
$same('a name is removed', $store->all('name'), []);
$same('the limit of a day', [$store->spend(6, 10, 100), $store->spend(6, 10, 100), $store->spend(4, 10, 100)], [true, false, true]);

// The two rounds of a page: what PHP knows, and then the answers of the engine in the browser.
$api = new Api(new Store('two', ':memory:'));
$page = ['from' => 'en', 'to' => 'ar', 'boxes' => [['text' => 'WAIT!', 'kind' => 'say'], ['text' => 'THE KITE IS STUCK IN THE TREE.', 'kind' => 'say']]];
$first = $api->translate($page);
$same('first round: one line is known', [array_column($first['lines'], 'text'), $first['lines'][1]], [['انتظر!'], null]);
$same('and the other one is asked for', (array) $first['ask'], ['en' => ['The kite is stuck in the tree.']]);
$second = $api->translate($page + ['answers' => ['en' => ['The kite is stuck in the tree.' => 'الطائرة الورقية عالقة في الشجرة.']]]);
$same('second round: both have a text', array_column($second['lines'], 'text'), ['انتظر!', 'الطائرة الورقية عالقة في الشجرة']);
$same('a corrected line is kept', $api->remember(['from' => 'en', 'to' => 'ar', 'lines' => [['THE KITE IS STUCK.', 'علقت الطائرة'], ['', 'x']]]), ['kept' => 1]);
foreach (['no language' => ['from' => 'xx'] + $page, 'twice the same language' => ['to' => 'en'] + $page, 'no boxes' => ['boxes' => []] + $page] as $what => $bad) {
    try {
        $api->translate($bad);
        $same("$what is refused", false, true);
    } catch (InvalidArgumentException) {
        $same("$what is refused", true, true);
    }
}

// Answers of an AI, which come in many forms.
$same('plain JSON', Ai::read('{"lines":[{"i":0,"text":"أهلاً"}]}'), [0 => 'أهلاً']);
$same('JSON with words around it', Ai::read("<think>hm [1]</think>Here:\n```json\n[{\"i\":2,\"text\":\"لا\"}]\n```"), [2 => 'لا']);
$same('no JSON at all', Ai::read('I would rather not.'), []);
$same('an answer in the wrong language', [Ai::written('これは何', 'ar'), Ai::written('ما هذا، Kaito؟', 'ar')], [false, true]);

// Both languages of the site have the same texts, with the same places to fill in.
$texts = array_map(static fn (string $lang): array => array_map(static function (string $text): array {
    preg_match_all('/\{\w+\}/', $text, $m);
    sort($m[0]);
    return array_unique($m[0]);
}, require ROOT . "/lang/$lang.php"), ['ar', 'en']);
$same('texts of the site', $texts[0], $texts[1]);

echo $wrong ? "\n$wrong of $checks checks failed.\n" : "$checks checks, all fine.\n";
exit($wrong ? 1 : 0);
