<?php

// What people put at a name, and the Arabic with the name (*) in it: "Mr. *" in front of it, "*さん" behind it.
// "common" are everyday words that people in stories are called by as well.

declare(strict_types=1);

return [
'front' => [
    'en' => <<<'LIST'
mr mister=السيد *; mrs ms lady madam=السيدة *; miss=الآنسة *; lord=اللورد *; sir=السير *; king=الملك *; queen=الملكة *; prince=الأمير *
princess=الأميرة *; emperor=الإمبراطور *; captain=القائد *; commander=القائد *; general=الجنرال *; colonel=العقيد *; major=الرائد *
lieutenant=الملازم *; sergeant=الرقيب *; officer=الضابط *; detective=المحقق *; inspector=المفتش *; doctor dr=الدكتور *; professor prof=البروفيسور *
teacher=الأستاذ *; master=المعلم *; coach=المدرب *; chief=الزعيم *; boss=الزعيم *; uncle=العم *; aunt auntie=العمة *; grandpa grandfather=الجد *
grandma grandmother=الجدة *; brother bro=أخي *; sister sis=أختي *; saint=القديس *
LIST,
],

'behind' => [
    'en' => <<<'LIST'
san=*-سان; sama=*-ساما; kun=*-كون; chan=*-تشان; senpai=* سينباي; sensei=* سينسي; dono=*-دونو; nim=*-نيم; ssi=*-شي; hyung=* هيونغ; oppa=* أوبا
noona=* نونا; unnie=* أوني
LIST,
    'ja' => <<<'LIST'
さん=*-سان; さま 様=*-ساما; くん 君=*-كون; ちゃん=*-تشان; せんぱい センパイ 先輩=* سينباي; せんせい 先生=* سينسي; どの 殿=*-دونو; 隊長 団長=القائد *; 船長=القبطان *; 将軍=الجنرال *
博士=الدكتور *; 師匠=المعلم *; 王=الملك *; 女王=الملكة *; 王子=الأمير *; 姫 王女=الأميرة *; 兄さん お兄さん 兄ちゃん お兄ちゃん にいさん にいちゃん 兄=أخي *
姉さん お姉さん 姉ちゃん お姉ちゃん ねえさん ねえちゃん 姉=أختي *; おじさん=العم *; おばさん=العمة *
LIST,
    'ko' => <<<'LIST'
씨=*-شي; 님=*-نيم; 형 형님=* هيونغ; 오빠=* أوبا; 누나=* نونا; 언니=* أوني; 선배 선배님=* سونبي; 선생님=الأستاذ *; 대장 대장님=القائد *; 왕자님=الأمير *; 공주님=الأميرة *; 군 양 아 야=*
LIST,
    'zh' => <<<'LIST'
先生=السيد *; 小姐=الآنسة *; 女士=السيدة *; 哥 哥哥=الأخ *; 姐 姐姐=الأخت *; 老师 老師=الأستاذ *; 队长 隊長 团长 團長=القائد *; 船长 船長=القبطان *; 将军 將軍=الجنرال *; 博士=الدكتور *
国王 國王=الملك *; 女王=الملكة *; 王子=الأمير *; 公主=الأميرة *; 大人=السيد *; 师父 師父 师傅=المعلم *; 前辈 前輩=* سينباي; 同学 同學=*
LIST,
],

'common' => <<<'LIST'
angel apple arrow baby baron bear bell black blade blue boss brave brown captain cat chance chief cloud crow crown dash dawn day death
destiny doc doctor dog dragon dusk eagle earth echo faith fire flame flash forest fox frost ghost glory gold grace gray green grey gun guy
hawk heart hero honey hope hunter ice iron joker joy judge justice king knight lady leaf lion lord lucky magic major mark master may mercy
might mint miracle mist moon night ocean patience peach power pride prince princess queen rain raven red river rock rose saint scar sea shade
shadow shark silver sky smoke snake snow soul spike spirit star steel stone storm strong summer sun sword teach thunder tiger trip virtue
white will wind winter wolf wood yellow young
LIST,
];
