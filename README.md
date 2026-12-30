<div dir="rtl">

<p><img src="images/banner.png" alt="MangaPeak: المانجا بلغتك، داخل صفحتها"></p>

# MangaPeak

عملت MangaPeak لأترجم فصول المانجا والمانهوا داخل الصفحة نفسها: يمسح النص الأصلي من الفقاعة، ويكتب الترجمة مكانه، ويترك الرسم كما هو.

[Read it in English](#english)

## الفكرة

أردت أن أقرأ الفصل بلغتي وعيني على الصفحة، بدون ترجمة مكتوبة على الجانب، وبدون ساعات على برنامج صور لمسح كل فقاعة وكتابتها من جديد.

لذلك جمعت الخطوات كلها في موقع واحد. ترفع الفصل، وتراجع النصوص التي وجدها، ثم تأخذ الصفحات نفسها بلغتك، جاهزة للقراءة أو للتعديل.

العربية عندي أولاً، والموقع يترجم بين خمس لغات في كل الاتجاهات: العربية والإنجليزية واليابانية والصينية والكورية.

## رحلة الصفحة

<p><img src="images/steps.png" alt="أربع حالات للصفحة نفسها: الأصل، ثم إيجاد النص، ثم مسح الحروف، ثم كتابة الترجمة"></p>

| الخطوة | ماذا يحدث |
| --- | --- |
| **إيجاد النص** | يبحث الموقع في الصفحة كلها عن الفقاعات وصناديق السرد والمؤثرات الصوتية، ويضع مربعاً مرقّماً حول كل نص. |
| **القراءة** | يقرأ كل مربع بقارئ يناسب لغته. |
| **المراجعة** | يعرض لك ما وجده قبل أن يغيّر أي شيء. تصحح النص، أو تحذف مربعاً، أو ترسم مربعاً حول نص فاته. |
| **التنظيف** | يفرّق بين حبر الحروف وخطوط الرسم، ويمسح الحروف وحدها. |
| **الترجمة** | يترجم النصوص، ويُبقي أسماء الشخصيات كما اخترتها. |
| **الكتابة** | يكتب الترجمة في مكان النص الأصلي وبحجمه ولونه، ويصغّرها فقط إذا ضاق المكان. |

## كيف بنيته

**الرسم أولاً.** نص بلا ترجمة أهون عندي من رسم خرّبه المسح. لذلك تبقى الصفحة الأصلية كما هي، ويأتي التنظيف طبقة شفافة فوقها. وإذا كان النص مكتوباً فوق الرسم مباشرة، يتركه الموقع ويضع عليه علامة، وأنت تقرر.

**الترجمة على مراحل.** يبحث الموقع أولاً في الترجمات التي حفظتها أنت، ثم في قاموسه بخمس لغات، ثم في قواعد للجمل الشائعة. وما لا يجده يرسله إلى الذكاء الاصطناعي نصاً فقط، ولا يرسل الصور إلى أي خدمة ترجمة.

**العمل الثقيل في المتصفح.** إيجاد النص وقراءته ومسحه تتم على جهازك، بشبكات صغيرة مفتوحة المصدر تعمل في الخلفية، فلا تتجمد الصفحة أثناء العمل.

**العربية احتاجت شغلاً خاصاً.** حروفها تتصل ويتغير شكلها، فجعلت الموقع يقيس السطر ويرسمه كاملاً من اليمين إلى اليسار، ويوازن الأسطر داخل الفقاعة.

## ماذا فيه أيضاً

| الجزء | ما يقدمه |
| --- | --- |
| **محرر** | 28 خطاً، وألوان وحدود وفقاعات، مع حفظ تلقائي. |
| **قارئ** | من فصل إلى فصل بالتمرير، أو صفحة بصفحة. |
| **قاموس أسماء** | يبقى اسم الشخصية نفسه في كل الفصول. |
| **ذاكرة ترجمة** | تتعلم من فصل موجود بلغتين، وتعيد استعمال الجمل نفسها. |
| **مكتبة خاصة** | لا يرى فصولك أي مستخدم آخر، وتستطيع تصدير الفصل ملف ZIP. |

## التقنيات

استعملت HTML وCSS وJavaScript بلا إطار عمل، وCanvas للرسم والكتابة، وWebAssembly وWeb Workers لتشغيل الشبكات داخل المتصفح، وNode.js لأدوات المشروع.

## عن هذا المستودع

أشرح هنا فكرة المشروع فقط. هو مشروع شخصي وما زلت أطوّره، والكود غير منشور.

الرسوم في هذه الصفحة توضيحية. جميع الحقوق محفوظة.

</div>

---

## English

I built MangaPeak to translate manga and manhwa chapters inside the page itself. It removes the original text from the bubble, writes the translation in its place, and leaves the drawing as it was.

### The idea

I wanted to read a chapter in my own language with my eyes on the page, without a translation sitting beside it, and without hours in an image editor clearing and lettering every bubble.

So I put all the steps into one website. You upload a chapter, check the text it found, and get the same pages back in your language, ready to read or edit.

Arabic comes first for me, and the site works between five languages in every direction: Arabic, English, Japanese, Chinese and Korean.

### The journey of a page

| Step | What happens |
| --- | --- |
| **Find** | The site searches the whole page for bubbles, narration boxes and sound effects, and puts a numbered box around each text. |
| **Read** | It reads every box with a reader suited to its language. |
| **Review** | It shows you what it found before changing anything. You can correct a text, delete a box, or draw one around a text it missed. |
| **Clean** | It tells the ink of the letters apart from the lines of the drawing, and removes only the letters. |
| **Translate** | It translates the text and keeps character names the way you chose them. |
| **Letter** | It writes the translation where the original was, in its size and colour, and shrinks it only when space runs out. |

### How I built it

**The drawing comes first.** I would rather leave a text untranslated than ruin a drawing. So the original page stays as it is, and the cleaning is a transparent layer on top. When text sits directly on the drawing, the site leaves it, marks it, and lets you decide.

**Translation goes in stages.** The site looks in your own saved translations first, then in its five-language dictionary, then in rules for common phrases. What it cannot find there goes to an AI as text only, and no image is sent to a translation service.

**The heavy work runs in the browser.** Finding, reading and removing text happen on your device, with small open-source networks working in the background, so the page stays responsive.

**Arabic needed its own work.** Its letters join and change shape, so I made the site measure and draw each line as a whole, from right to left, and balance the lines inside the bubble.

### Also inside

An editor with 28 fonts, a reader that scrolls from chapter to chapter, a dictionary for character names, a translation memory that can learn from a chapter that exists in two languages, a private library, and ZIP export.

### Built with

I used HTML, CSS and JavaScript without a framework, Canvas for drawing and lettering, WebAssembly and Web Workers to run the networks in the browser, and Node.js for the project's tools.

### About this repository

I only explain the idea here. MangaPeak is a personal project that I am still working on, and its code is not published.

The pictures on this page are illustrations. All rights reserved.
