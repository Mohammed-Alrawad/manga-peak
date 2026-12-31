<?php

/*
 * Settings. Copy this file to config.php and change what you need. config.php stays out of the repository.
 * The site works without it: then there is no AI, and lines that the dictionary does not know are translated by the
 * engine in the browser.
 *
 * On a server the same settings can be variables: MANGAPEAK_AI_URL, MANGAPEAK_AI_KEY and so on.
 */

return [
    'ai' => [
        // The full address of a chat service that takes "messages" and answers with "choices". A program on your own
        // machine will do as well, like http://localhost:8080/v1/chat/completions.
        'url' => '',
        'key' => '',
        'model' => '',

        // How many lines the AI translates in a day: for one reader, and for all of them together.
        'lines_each' => 300,
        'lines_all' => 3000,
    ],
];
