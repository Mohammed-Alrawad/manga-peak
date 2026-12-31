<?php

// One form for many spellings, for looking things up: several ways = the form that is compared.
// "kana" writes words in kana, "spoken" makes long and rough forms plain, "roman" gives the sound of kana in Latin letters.

declare(strict_types=1);

return [
    'en' => <<<'LIST'
i'm im=i am; you're youre=you are; we're=we are; they're theyre=they are; he's hes=he is; she's shes=she is; it's its=it is; that's thats=that is
there's theres=there is; here's heres=here is; what's whats=what is; who's whos=who is; where's wheres=where is; how's hows=how is; when's=when is
why's=why is; name's=name is; everyone's=everyone is; everything's=everything is; something's=something is; someone's=someone is; nothing's=nothing is
i've ive=i have; you've youve=you have; we've weve=we have; they've theyve=they have; i'll=i will; you'll youll=you will; he'll=he will; she'll=she will
it'll itll=it will; we'll=we will; they'll theyll=they will; that'll=that will; there'll=there will; i'd=i would; you'd youd=you would; he'd=he would
she'd=she would; we'd=we would; they'd theyd=they would; let's lets=let us; cannot can't cant=can not; won't wont=will not; don't dont=do not
doesn't doesnt=does not; didn't didnt=did not; isn't isnt=is not; aren't arent=are not; wasn't wasnt=was not; weren't werent=were not
haven't havent=have not; hasn't hasnt=has not; hadn't hadnt=had not; couldn't couldnt=could not; wouldn't wouldnt=would not
shouldn't shouldnt=should not; mustn't mustnt=must not; gonna=going to; wanna=want to; gotta=got to; gimme=give me; lemme=let me; dunno=do not know
c'mon cmon=come on; ya=you; yer=your; 'em em=them; outta=out of; kinda=kind of; sorta=sort of; y'all yall=you all; u=you; ok=okay; alright=all right
'cause cuz coz=because; til till 'til=until; dammit=damn it; goddammit goddamnit=damn it; nothin=nothing; somethin=something; thankyou=thank you
colour=color; honour=honor; armour=armor; favourite=favorite; rumour=rumor; neighbour=neighbor
LIST,
    'kana' => <<<'LIST'
今日=きょう; 昨日=きのう; 明日=あした; 一人 独り=ひとり; 二人=ふたり; 一つ=ひとつ; 子供 子ども=こども; 友達=ともだち; 俺=おれ; 私=わたし; 僕=ぼく; 君=きみ; 貴様=きさま; 貴方 貴女=あなた; お前=おまえ; 彼奴=あいつ; 奴=やつ; 誰=だれ; 皆=みんな
人=ひと; 兄ちゃん=にいちゃん; 兄さん=にいさん; 姉ちゃん=ねえちゃん; 姉さん=ねえさん; 父さん=とうさん; 母さん=かあさん; 爺=じい; 婆=ばあ; 化け物 化物=ばけもの; 何処=どこ; 何故=なぜ; 此処=ここ; 其処=そこ; 何だ=なんだ; 何で=なんで; 何て=なんて
何と=なんと; 何の=なんの; 何=なに; 事=こと; 物=もの; 者=もの; 時=とき; 所=ところ; 為=ため; 訳=わけ; 筈=はず; 様=さま; 達=たち; 程=ほど; 位=くらい; 迄=まで; 前=まえ; 後=あと; 今=いま; 大丈夫=だいじょうぶ; 本当=ほんとう; 本気=ほんき
一緒=いっしょ; 一体=いったい; 絶対=ぜったい; 全然=ぜんぜん; 全部=ぜんぶ; 全て=すべて; 多分=たぶん; 勿論=もちろん; 沢山=たくさん; 直ぐ=すぐ; 仕方=しかた; 無駄=むだ; 無理=むり; 駄目=だめ; 元気=げんき; 心配=しんぱい; 約束=やくそく
有難う 有り難う=ありがとう; 御免=ごめん; 下さ=くださ; お早う=おはよう; 今晩は=こんばんは; 久し振り 久しぶり=ひさしぶり; 宜しく=よろしく; 畏まり=かしこまり; 済み=すみ; 済ま=すま; 分か 解か 判か=わか; 解る 判る=わかる; 解っ 判っ=わかっ; 解り 判り=わかり
知=し; 思=おも; 出来=でき; 居=い; 有=あ; 在=あ; 無=な; 良い=いい; 良=よ; 見=み; 観=み; 聞=き; 聴=き; 訊=き; 来い=こい; 来る=くる; 来た=きた; 来て=きて; 来な=こな; 来ま=きま; 行く=いく; 行け=いけ; 行こ=いこ; 行か=いか; 行き=いき
言う 云う=いう; 言わ=いわ; 待=ま; 逃げ=にげ; 逃が=にが; 助け=たすけ; 助か=たすか; 頼=たの; 任せ=まかせ; 頑張=がんば; 終わ 終=おわ; 始ま=はじま; 始め=はじめ; 戻=もど; 帰=かえ; 返=かえ; 変わ=かわ; 手伝=てつだ; 教え=おしえ; 考え=かんがえ
間違=まちが; 黙=だま; 止めろ=やめろ; 止めて=やめて; 止まれ=とまれ; 死=し; 殺=ころ; 倒=たお; 負=ま; 勝=か; 強=つよ; 弱=よわ; 許=ゆる; 忘=わす; 覚え=おぼえ; 起き=おき; 寝=ね; 食べ=たべ; 食え 喰え=くえ; 食う 喰う=くう; 食ら 喰ら=くら; 飲=の
泣=な; 笑=わら; 怒=おこ; 走=はし; 隠=かく; 守=まも; 戦=たたか; 闘=たたか; 信じ=しんじ; 離=はな; 放=はな; 捕まえ=つかまえ; 伏せ=ふせ; 急=いそ; 危な=あぶな; 立=た; 凄=すご; 酷=ひど; 怖=こわ; 恐い=こわい; 恐ろ=おそろ; 痛=いた; 可愛=かわい
綺麗 奇麗=きれい; 美味し=おいし; 美味い 旨い 上手い=うまい; 馬鹿 莫迦=ばか; 阿呆=あほ; 嘘 噓=うそ; 嫌い=きらい; 嫌=いや; 煩 五月蝿=うるさ; 静か=しずか; 嬉=うれ; 悲=かな; 寂 淋=さび; 楽し=たのし; 寒=さむ; 暑=あつ; 熱=あつ; 眩=まぶ; 眠=ねむ
早=はや; 速=はや; 遅=おそ; 気持ち=きもち; 構=かま
LIST,
    'spoken' => <<<'LIST'
ておい=とい; ておけ=とけ; ておく=とく; ていた=てた; ていて=てて; ている=てる; ていな=てな; ていま=てま; でいた=でた; でいる=でる; てしまっ ちまっ=ちゃっ; でしまっ じまっ=じゃっ; てしまう ちまう=ちゃう; でしまう=じゃう; のだ=んだ; のです=んです
ではな=じゃな; なければ なくちゃ なくては=なきゃ; ってば=って; すげえ=すごい; うるせえ=うるさい; やべえ=やばい; いてえ=いたい; うめえ=うまい; でけえ=でかい; こええ=こわい; つええ=つよい; おせえ=おそい; はええ=はやい; ひでえ=ひどい; くせえ=くさい
ちげえ=ちがう; おめえ=おまえ; しれねえ=しれない; たけえ=たかい; わりい=わるい; さみい=さむい; あちい=あつい; ありえねえ=ありえない; うっせえ=うるさい
LIST,
    'ko' => <<<'LIST'
무엇을 뭐를=뭘; 무엇=뭐; 무얼=뭘; 우리들=우리; 너희들=너희; 것은=건; 것이=게; 것을=걸; 것=거; 거에요 거예요=거야; 안되=안돼
LIST,
    'zh' => <<<'LIST'
甚么 啥=什么; 哪儿=哪里; 这儿=这里; 那儿=那里; 您 妳=你; 没有=没; 怎样=怎么样; 咱们=我们; 俺=我; 一会儿=一会; 为何=为什么
LIST,
    'roman' => <<<'LIST'
きゃ=kya きゅ=kyu きょ=kyo しゃ=sha しゅ=shu しょ=sho ちゃ=cha ちゅ=chu ちょ=cho にゃ=nya にゅ=nyu にょ=nyo ひゃ=hya ひゅ=hyu ひょ=hyo みゃ=mya みゅ=myu みょ=myo
りゃ=rya りゅ=ryu りょ=ryo ぎゃ=gya ぎゅ=gyu ぎょ=gyo じゃ=ja じゅ=ju じょ=jo びゃ=bya びゅ=byu びょ=byo ぴゃ=pya ぴゅ=pyu ぴょ=pyo ふぁ=fa ふぃ=fi ふぇ=fe ふぉ=fo てぃ=ti
でぃ=di しぇ=she じぇ=je ちぇ=che うぃ=wi うぇ=we うぉ=wo あ=a い=i う=u え=e お=o か=ka き=ki く=ku け=ke こ=ko さ=sa し=shi す=su せ=se そ=so た=ta ち=chi つ=tsu
て=te と=to な=na に=ni ぬ=nu ね=ne の=no は=ha ひ=hi ふ=fu へ=he ほ=ho ま=ma み=mi む=mu め=me も=mo や=ya ゆ=yu よ=yo ら=ra り=ri る=ru れ=re ろ=ro わ=wa
を=o ん=n が=ga ぎ=gi ぐ=gu げ=ge ご=go ざ=za じ=ji ず=zu ぜ=ze ぞ=zo だ=da ぢ=ji づ=zu で=de ど=do ば=ba び=bi ぶ=bu べ=be ぼ=bo ぱ=pa ぴ=pi ぷ=pu ぺ=pe
ぽ=po ゔ=vu ぁ=a ぃ=i ぅ=u ぇ=e ぉ=o ゃ=ya ゅ=yu ょ=yo
LIST,
];
