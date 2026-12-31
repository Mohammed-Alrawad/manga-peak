<div dir="rtl">

<p><img src="images/banner.png" alt="MangaPeak: المانجا بلغتك، داخل صفحتها"></p>

# MangaPeak

عملت MangaPeak لأترجم فصول المانجا والمانهوا داخل الصفحة نفسها: يمسح النص الأصلي من الفقاعة، ويكتب الترجمة مكانه، ويترك الرسم كما هو.

هذه نسخة PHP من المشروع، بلا إطار عمل وبلا Composer. تترجم بين خمس لغات في كل الاتجاهات: العربية والإنجليزية واليابانية والصينية والكورية.

[Read it in English](#english)

## جرّبه على جهازك

تحتاج PHP 8.1 أو أحدث، مع الإضافات `mbstring` و`intl` و`pdo_sqlite`. نزّل المشروع، وافتح سطر الأوامر في مجلده، واكتب:

```
php -S localhost:8000 -t public
```

ثم افتح `http://localhost:8000`، واختر «ترجم فصلاً»، ثم «جرّب بصفحة جاهزة».

في المرة الأولى ينزّل المتصفح القارئ (35 م.ب). وإذا لم يكن فيه مترجم خاص به، ينزّل واحداً أيضاً (من 30 إلى 80 م.ب حسب اللغة). بعدها يبقى كل شيء على جهازك.

إذا كنت تستعمل XAMPP وظهرت لك رسالة عن `intl`، فافتح ملف `php.ini` واحذف الفاصلة المنقوطة من أول السطر `;extension=intl`.

## رحلة الصفحة

<p><img src="images/steps.png" alt="أربع حالات للصفحة نفسها: الأصل، ثم إيجاد النص، ثم مسح الحروف، ثم كتابة الترجمة"></p>

| الخطوة | ماذا يحدث | أين |
| --- | --- | --- |
| **القراءة** | شبكتان صغيرتان تجدان أسطر النص في الصفحة وتقرآنها. | المتصفح |
| **المراجعة** | ترى كل نص في مربع مرقّم. تصحّحه، أو تغيّر حجم مربعه، أو ترسم مربعاً حول نص فات الموقع. | المتصفح |
| **الترجمة** | يبحث الموقع في أسمائك وجملك المحفوظة، ثم في قاموسه، ثم يركّب الجمل القصيرة بالقواعد. | PHP |
| **ما بقي** | يترجمه الذكاء الاصطناعي إذا ضبطته، وإلا فمترجم صغير داخل المتصفح. | PHP أو المتصفح |
| **المسح والكتابة** | يفرّق بين حبر الحروف وخطوط الرسم، ويمسح الحروف وحدها، ثم يكتب الترجمة مكانها. | المتصفح |

<p><img src="images/desk.png" alt="شاشة المراجعة: الصفحة ونصوصها في مربعات مرقّمة، وبجانبها كل نص مع ترجمته"></p>

## ما كتبته بـPHP

| الملف في `src` | عمله |
| --- | --- |
| `Translator.php` | يقرر من يجيب عن كل سطر، وبأي ترتيب. |
| `Dictionary.php` و`Words.php` | يبحثان في القاموس: جمل كاملة وكلمات ومؤثرات صوتية بخمس لغات. |
| `Composer.php` و`Rules.php` | يركّبان الجمل من أجزائها، مثل `W-wait!` و`Run, captain!` و`三日後`. |
| `Names.php` | يُبقي اسم الشخصية كما اخترته، حتى لو كتبه المترجم بطريقة أخرى. |
| `Spelling.php` | يكتب الاسم الأجنبي بحروف عربية كما يُلفظ. |
| `Memory.php` | يعيد استعمال الجمل التي صحّحتها أنت. |
| `Ai.php` | يسأل الذكاء الاصطناعي، ولا يقبل جواباً مكتوباً بلغة غير المطلوبة. |
| `Store.php` | يحفظ الأسماء والجمل في SQLite. |
| `Http.php` و`Api.php` | يستقبلان الطلبات ويفحصانها. |

كل ما يلمس الصورة بقي بـJavaScript في `public/js`، لأنه يعمل على جهازك أنت. لذلك لا تُرفع صفحاتك إلى أي خادم.

## الذكاء الاصطناعي اختياري

يعمل الموقع بدون أي مفتاح. إذا أردت ترجمة أفضل، فانسخ `config.example.php` إلى `config.php` واكتب فيه عنوان الخدمة واسم النموذج والمفتاح. لا يدخل هذا الملف إلى المستودع.

## الخصوصية والحماية

- تبقى الصور في متصفحك. النصوص وحدها تذهب إلى PHP.
- لا حسابات. يعرف الموقع القارئ برقم عشوائي في الكوكي، ولا يحفظ إلا بصمة هذا الرقم.
- كل نموذج يحفظ شيئاً يحمل رمزاً يثبت أنه جاء من صفحات الموقع نفسه.
- يمر كل نص يكتبه القارئ بـ`htmlspecialchars` قبل عرضه، ولا يدخل إلى قاعدة البيانات إلا عبر استعلام مجهّز مسبقاً (prepared statement).
- تحدد ترويسة CSP من أين يُسمح بتحميل الملفات، وتُفحص بصمة كل محرك قبل تشغيله.
- الإعدادات وقاعدة البيانات خارج مجلد `public`، فلا يصل إليها المتصفح.

## الاختبارات

```
php tests/run.php
```

النسخة الأولى من MangaPeak مكتوبة بـJavaScript. في الاختبارات 151 سطراً بخمس لغات مع ترجمتها في تلك النسخة، وعلى نسخة PHP أن تترجمها بالكلمات نفسها.

## حدوده

لا يعرف القاموس كل جملة، والمترجم الصغير يخطئ أحياناً. لذلك تستطيع تصحيح أي ترجمة، ويتذكرها الموقع في الفصل القادم. وإذا كان النص مكتوباً فوق الرسم مباشرة، يضع الموقع عليه علامة ولا يمسحه، وأنت تقرر.

## ما استعنت به

| المشروع | عمله هنا | الرخصة |
| --- | --- | --- |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | يشغّل الشبكات داخل المتصفح | MIT |
| [PP-OCR](https://github.com/PaddlePaddle/PaddleOCR) و[نسخته للمانجا](https://huggingface.co/fumetodev/PP-OCRv6_small_rec_manga_ONNX) | يجد النص ويقرؤه | Apache-2.0 |
| [Bergamot](https://github.com/browsermt/bergamot-translator) و[نماذج ترجمة Firefox](https://github.com/mozilla/firefox-translations-models) | المترجم الصغير داخل المتصفح | MPL-2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) | يفتح ملفات PDF | Apache-2.0 |

الخطوط من Google Fonts. لا يحتوي المستودع على أي ملف من هذه المشاريع، بل ينزّلها المتصفح من مصدرها.

## الحقوق

هذا مشروع شخصي وما زلت أطوّره. الرسوم في هذه الصفحة توضيحية. جميع الحقوق محفوظة.

</div>

---

## English

I built MangaPeak to translate manga and manhwa chapters inside the page itself. It removes the original text from the bubble, writes the translation in its place, and leaves the drawing as it was.

This is the PHP version of the project, without a framework and without Composer. It translates between five languages in every direction: Arabic, English, Japanese, Chinese and Korean.

### Try it

You need PHP 8.1 or newer with the extensions `mbstring`, `intl` and `pdo_sqlite`. Download the project, open a terminal in its folder and run:

```
php -S localhost:8000 -t public
```

Then open `http://localhost:8000`, choose “Translate a chapter” and then “Try it with a sample page”.

The first time, the browser downloads the reader (35 MB). If it has no translator of its own, it downloads one as well (30 to 80 MB, depending on the language). After that everything stays on your device.

If you use XAMPP and see a message about `intl`, open `php.ini` and remove the semicolon in front of `;extension=intl`.

### The journey of a page

| Step | What happens | Where |
| --- | --- | --- |
| **Read** | Two small networks find the lines of text on the page and read them. | Browser |
| **Check** | You see every text in a numbered box. You can correct it, resize its box, or draw a box around a text that was missed. | Browser |
| **Translate** | The site looks in your own names and saved lines, then in its dictionary, and puts short lines together with rules. | PHP |
| **What is left** | It goes to an AI if you have set one up, and otherwise to a small translator inside the browser. | PHP or browser |
| **Clean and letter** | The site tells the ink of the letters from the lines of the drawing, removes only the letters, and writes the translation in their place. | Browser |

### What I wrote in PHP

| File in `src` | What it does |
| --- | --- |
| `Translator.php` | Decides who answers for a line, and in which order. |
| `Dictionary.php`, `Words.php` | Search the dictionary: whole lines, words and sound effects in five languages. |
| `Composer.php`, `Rules.php` | Put lines together from their parts, like `W-wait!`, `Run, captain!` and `三日後`. |
| `Names.php` | Keeps the name of a character the way you chose it, even when the translator spells it in another way. |
| `Spelling.php` | Writes a foreign name in Arabic letters, by its sound. |
| `Memory.php` | Uses the lines again that you have corrected. |
| `Ai.php` | Asks the AI, and refuses an answer that is not in the right language. |
| `Store.php` | Keeps names and lines in SQLite. |
| `Http.php`, `Api.php` | Receive requests and check them. |

Everything that touches the picture is still JavaScript, in `public/js`, because it runs on your own device. That is why your pages are never uploaded to a server.

### The AI is optional

The site works without any key. For better translations, copy `config.example.php` to `config.php` and fill in the address of the service, the name of the model and the key. That file stays out of the repository.

### Privacy and security

- Pictures stay in your browser. Only the texts go to PHP.
- There are no accounts. The site knows a reader by a random number in a cookie, and stores only the hash of that number.
- Every form that saves something carries a token that proves it came from the site's own pages.
- Whatever a reader types goes through `htmlspecialchars` before it is shown, and reaches the database only in prepared statements.
- A CSP header says where files may be loaded from, and the hash of every engine is checked before it runs.
- The settings and the database are outside of `public`, so a browser cannot reach them.

### Tests

```
php tests/run.php
```

The first version of MangaPeak is written in JavaScript. The tests hold 151 lines in five languages with the translations of that version, and the PHP version has to give the same words.

### Limits

The dictionary does not know every line, and the small translator makes mistakes. So you can correct any translation, and the site remembers it for the next chapter. When text sits directly on the drawing, the site marks it and does not erase it, and you decide.

### Credits

[ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) runs the networks. [PP-OCR](https://github.com/PaddlePaddle/PaddleOCR) and [its manga edition](https://huggingface.co/fumetodev/PP-OCRv6_small_rec_manga_ONNX) (Apache-2.0) find and read the text. [Bergamot](https://github.com/browsermt/bergamot-translator) and the [Firefox translation models](https://github.com/mozilla/firefox-translations-models) (MPL-2.0) are the small translator. [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0) opens PDF files. The fonts come from Google Fonts. The repository contains none of these files: the browser downloads them from their sources.

MangaPeak is a personal project that I am still working on. The pictures on this page are illustrations. All rights reserved.
