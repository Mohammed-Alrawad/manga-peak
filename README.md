<div dir="rtl">

<p><img src="images/banner.png" alt="MangaPeak: المانجا بلغتك، داخل صفحتها"></p>

# MangaPeak

موقع يترجم فصول المانجا والمانهوا داخل الصفحة نفسها: يمسح النص الأصلي من الفقاعة، ويكتب الترجمة مكانه، ويترك الرسم كما هو.

[Read it in English](#english)

## الفكرة

من يريد قراءة فصل غير مترجم أمامه عادةً طريقان: ترجمة تظهر بجانب الصفحة وتقطع عليه القراءة، أو ساعات على برنامج صور لمسح كل فقاعة وكتابتها من جديد.

MangaPeak يجمع الخطوات كلها في مكان واحد. ترفع الفصل، وتراجع النصوص التي وجدها الموقع، ثم تحصل على الصفحات نفسها بلغتك، جاهزة للقراءة أو للتعديل.

يترجم بين خمس لغات في كل الاتجاهات: العربية والإنجليزية واليابانية والصينية والكورية. والعربية هي نقطة البداية فيه، لا إضافة جاءت في النهاية.

## رحلة الصفحة

<p><img src="images/steps.png" alt="أربع حالات للصفحة نفسها: الأصل، ثم إيجاد النص، ثم مسح الحروف، ثم كتابة الترجمة"></p>

| الخطوة | ما يحدث فيها |
| --- | --- |
| **إيجاد النص** | يبحث الموقع في الصفحة كلها عن الفقاعات وصناديق السرد والمؤثرات الصوتية، ويضع حول كل نص مربعاً مرقّماً. |
| **القراءة** | يقرأ ما في كل مربع بقارئ يناسب لغته. |
| **المراجعة** | يعرض ما وجده قبل أن يغيّر أي شيء. يستطيع المستخدم أن يصحح النص، أو يحذف مربعاً، أو يرسم مربعاً حول نص لم يُكتشف. |
| **التنظيف** | يميّز حبر الحروف من خطوط الرسم، ويمسح الحروف وحدها. |
| **الترجمة** | يترجم النصوص مع المحافظة على أسماء الشخصيات كما اختارها المستخدم. |
| **الكتابة** | يكتب الترجمة في مكان النص الأصلي وبحجمه ولونه، ولا يصغّرها إلا إذا ضاق المكان. |

## كيف بُني

**الرسم لا يُمس.** تبقى الصفحة الأصلية كما هي، والتنظيف طبقة شفافة فوقها. أما النص المكتوب فوق الرسم مباشرة فيتركه الموقع ويضع عليه علامة، والقرار للمستخدم.

**الذكاء الاصطناعي ليس أول من يُسأل.** يبحث الموقع أولاً في الترجمات التي حفظها المستخدم، ثم في قاموس بخمس لغات، ثم في قواعد للجمل الشائعة. وما بقي يذهب إلى الذكاء الاصطناعي نصاً فقط، فلا تُرسل الصور إلى أي خدمة ترجمة.

**العمل الثقيل داخل المتصفح.** إيجاد النص وقراءته ومسحه تتم على جهاز المستخدم، بشبكات صغيرة مفتوحة المصدر تعمل في الخلفية، فلا تتجمد الصفحة أثناء العمل.

**العربية لها عناية خاصة.** الحروف العربية تتصل ويتغير شكلها، لذلك يُقاس السطر ويُرسم كاملاً لا حرفاً حرفاً، من اليمين إلى اليسار، وبأسطر متوازنة داخل الفقاعة.

## ماذا فيه أيضاً

| الجزء | ما يقدمه |
| --- | --- |
| **محرر** | 28 خطاً، وألوان وحدود وفقاعات، مع حفظ تلقائي. |
| **قارئ** | من فصل إلى فصل بالتمرير، أو صفحة بصفحة. |
| **قاموس أسماء** | يبقى اسم الشخصية نفسه في كل الفصول. |
| **ذاكرة ترجمة** | تتعلم من فصل موجود بلغتين، وتعيد استعمال الجمل نفسها. |
| **مكتبة خاصة** | لا يرى فصولك أي مستخدم آخر، وتستطيع تصدير الفصل ملف ZIP. |

## التقنيات

HTML وCSS وJavaScript بلا إطار عمل، وCanvas للرسم والكتابة، وWebAssembly وWeb Workers لتشغيل الشبكات داخل المتصفح، وNode.js لأدوات المشروع.

## عن هذا المستودع

هذا شرح للفكرة فقط. المشروع شخصي وما زال قيد التطوير، والكود غير منشور هنا.

الرسوم في هذه الصفحة توضيحية. جميع الحقوق محفوظة.

</div>

---

## English

MangaPeak is a website that translates manga and manhwa chapters inside the page itself. It removes the original text from the bubble, writes the translation in its place, and leaves the drawing as it was.

### The idea

Reading an untranslated chapter usually leaves two choices: a translation shown next to the page, which breaks the reading, or hours in an image editor, clearing and lettering every bubble by hand.

MangaPeak puts all of those steps in one place. You upload a chapter, check the text it found, and get the same pages back in your language, ready to read or edit.

It works between five languages in every direction: Arabic, English, Japanese, Chinese and Korean. Arabic was the starting point, not something added at the end.

### The journey of a page

| Step | What happens |
| --- | --- |
| **Find** | Searches the whole page for bubbles, narration boxes and sound effects, and puts a numbered box around each text. |
| **Read** | Reads every box with a reader suited to its language. |
| **Review** | Shows what it found before changing anything. The user can correct a text, delete a box, or draw one around a text that was missed. |
| **Clean** | Tells the ink of the letters apart from the lines of the drawing, and removes only the letters. |
| **Translate** | Translates the text and keeps character names the way the user chose them. |
| **Letter** | Writes the translation where the original was, in its size and colour, and shrinks it only when space runs out. |

### How it is built

**The drawing is never touched.** The original page stays as it is, and the cleaning is a transparent layer on top. Text that sits directly on the drawing is left alone and marked, and the user decides.

**AI is not the first one asked.** The site looks in the user's own saved translations first, then in a five-language dictionary, then in rules for common phrases. What is left goes to the AI as text only, so no image is ever sent to a translation service.

**The heavy work runs in the browser.** Finding, reading and removing text happen on the user's device, with small open-source networks working in the background, so the page stays responsive.

**Arabic gets its own treatment.** Arabic letters join and change shape, so a line is measured and drawn as a whole, never letter by letter, from right to left and balanced inside the bubble.

### Also inside

An editor with 28 fonts, a reader that scrolls from chapter to chapter, a dictionary for character names, a translation memory that can learn from a chapter that exists in two languages, a private library, and ZIP export.

### Built with

HTML, CSS and JavaScript without a framework, Canvas for drawing and lettering, WebAssembly and Web Workers to run the networks in the browser, and Node.js for the project's tools.

### About this repository

This is an explanation of the idea only. MangaPeak is a personal project that is still in development, and its code is not published here.

The pictures on this page are illustrations. All rights reserved.
