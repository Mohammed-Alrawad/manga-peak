<?php

// What stands before a name on a title page: original = Arabic = English.

declare(strict_types=1);

return [
    'east' => <<<'LIST'
原作=القصة=Story; 原著=القصة=Story; 原案=الفكرة=Concept; 作画=الرسم=Art; 画=الرسم=Art; 绘画=الرسم=Art; 绘=الرسم=Art; 絵=الرسم=Art; 漫画=مانغا=Manga; 作=تأليف=By
著=تأليف=By; 作者=المؤلف=Author; 著者=المؤلف=Author; 脚本=السيناريو=Script; 编剧=السيناريو=Script; 構成=الإعداد=Storyboard; 監修=الإشراف=Supervision
協力=بمساعدة=Thanks to; 翻訳=الترجمة=Translation; 翻译=الترجمة=Translation; 編集=التحرير=Editing
LIST,
    'ko' => <<<'LIST'
글=القصة=Story; 원작=القصة=Story; 그림=الرسم=Art; 작화=الرسم=Art; 각색=الإعداد=Adaptation; 만화=مانهوا=Manhwa; 작가=المؤلف=Author; 번역=الترجمة=Translation
LIST,
    'en' => <<<'LIST'
story=القصة=Story; story by=القصة=Story; original story=القصة=Story; written by=القصة=Story; art=الرسم=Art; art by=الرسم=Art; illustrated by=الرسم=Art
manga by=مانغا=Manga; author=المؤلف=Author; translation=الترجمة=Translation; translated by=الترجمة=Translation
LIST,
    'ar' => <<<'LIST'
القصة=القصة=Story; قصة=القصة=Story; الرسم=الرسم=Art; رسم=الرسم=Art; تأليف=تأليف=By; المؤلف=المؤلف=Author; الترجمة=الترجمة=Translation
ترجمة=الترجمة=Translation
LIST,
];
