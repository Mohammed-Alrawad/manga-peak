<?php

// How Arabic calls out to people: English = Arabic. "alone" ones do so even when they are the whole bubble ("Captain!"),
// "after" ones only behind "you" or another line ("Die, monster!").

declare(strict_types=1);

return [
    'alone' => <<<'LIST'
captain=أيها القبطان; doctor=يا دكتور; doc=يا دكتور; sir=يا سيدي; ma'am=يا سيدتي; madam=يا سيدتي; miss=يا آنسة; boss=يا زعيم; chief=يا زعيم
leader=أيها القائد; commander=أيها القائد; general=أيها الجنرال; teacher=يا أستاذ; professor=يا بروفيسور; master=يا معلمي; senior=يا زميلي
my lord=يا مولاي; my lady=يا سيدتي; your majesty=يا صاحب الجلالة; your highness=يا صاحب السمو; prince=أيها الأمير; princess=أيتها الأميرة; father=يا أبي
dad=يا أبي; daddy=يا أبي; papa=يا أبي; mother=يا أمي; mom=يا أمي; mommy=يا أمي; mama=يا أمي; big brother=يا أخي الكبير; older brother=يا أخي الكبير
little brother=يا أخي الصغير; brother=يا أخي; bro=يا أخي; big sister=يا أختي الكبيرة; older sister=يا أختي الكبيرة; little sister=يا أختي الصغيرة
sister=يا أختي; sis=يا أختي; grandpa=يا جدي; grandfather=يا جدي; grandma=يا جدتي; grandmother=يا جدتي; uncle=يا عمي; aunt=يا خالتي; son=يا بني
my son=يا بني; my daughter=يا ابنتي; my friend=يا صديقي; my friends=يا أصدقائي; buddy=يا صاحبي; pal=يا صاحبي; dude=يا رجل; kid=يا فتى; guys=يا رفاق
comrades=يا رفاق; ladies and gentlemen=سيداتي وسادتي; my love=يا حبي; darling=يا عزيزي; honey=يا عزيزي; idiot=أيها الأحمق; fool=أيها الأحمق
idiots=أيها الحمقى; fools=أيها الحمقى; bastard=أيها الوغد; bastards=أيها الأوغاد; coward=أيها الجبان; cowards=أيها الجبناء; liar=أيها الكاذب
traitor=أيها الخائن; brat=أيها الشقي; weakling=أيها الضعيف
LIST,
    'after' => <<<'LIST'
everyone=جميعاً; everybody=جميعاً; friend=يا صديقي; friends=يا أصدقائي; comrade=يا رفيقي; man=يا رجل; men=يا رجال; boy=يا فتى; boys=يا أولاد
girl=يا فتاة; girls=يا فتيات; old man=أيها العجوز; children=يا أطفال; kids=يا أطفال; king=أيها الملك; queen=أيتها الملكة; hero=أيها البطل
heroes=أيها الأبطال; soldier=أيها الجندي; soldiers=أيها الجنود; guards=أيها الحراس; knight=أيها الفارس; knights=أيها الفرسان; students=أيها الطلاب
officer=أيها الضابط; detective=أيها المحقق; stranger=أيها الغريب; human=أيها البشري; humans=أيها البشر; monster=أيها الوحش; monsters=أيها الوحوش
demon=أيها الشيطان; devil=أيها الشيطان; thief=أيها اللص; thieves=أيها اللصوص; pirate=أيها القرصان; pirates=أيها القراصنة; swordsman=أيها السيّاف
wizard=أيها الساحر; witch=أيتها الساحرة; villain=أيها الشرير; murderer=أيها القاتل; dragon=أيها التنين; ghost=أيها الشبح
LIST,
];
