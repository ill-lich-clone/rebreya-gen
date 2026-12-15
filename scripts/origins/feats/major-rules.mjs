import {effect as e,one,pb,alternatives} from "./helpers.mjs"

const schools={abj:"Ограждение",con:"Вызов",div:"Прорицание",enc:"Очарование",evo:"Воплощение",ill:"Иллюзия",nec:"Некромантия",trs:"Преобразование"}
const power=(mode)=>({key:"power-attack",mode,penalty:"pb",damage:"2pb"})
const master=(name,key,labels)=>alternatives("technique",name,labels.map(([mode,label])=>[mode,label,e(key,{mode})]))
const styles=(name,key,first,second,extra={})=>({
    ...extra,choices:[master(name,key,first).choices[0],
        {...master(name+" · вторая техника",key,second).choices[0],id:"second"}]
})
const twoOf=(name,key,options)=>({choices:["technique","second"].map((id,i)=>({
    ...master(name+" · "+(i+1),key,options).choices[0],id,...i && {distinctFrom:"technique"}}))})
const ritualBook=alternatives("tradition","Ритуальная книга",[
    ["wizard","Волшебник","int"],["bard","Бард","cha"],["cleric","Жрец","wis"],
    ["druid","Друид","wis"],["warlock","Колдун","cha"],["sorcerer","Чародей","cha"]
].map(([id,name,ability])=>[id,name,{...e("rituals",{tradition:id}),
    spellChoices:Array.from({length:2},()=>({level:1,classes:[id],ability,ritualOnly:true,slots:false})),
    note:"Переписывание найденных ритуалов в книгу выполняется между боями"}]))
const moon=(schools,bonus)=>({spellChoice:{schools,level:2},...e(bonus,bonus==="red-moon"?pb:{})})
export const majorRules={
    1345:{...e("brewer"),note:"Покупка, зависимость и варка проходят вне боя."},
    1643:{...e("spell-tattoo"),note:"Приобретение и переписывание формул происходят вне боя."},
    1316:alternatives("school","Школа магии",Object.entries(schools).map(([id,label])=>[id,label,e("school-dc",{school:id,bonus:1})])),
    1322:moon(["abj","div"],"white-moon"),1328:moon(["ill","trs"],"red-moon"),1334:moon(["enc","nec"],"black-moon"),
    1340:e("quick-thrust"),1356:e("luck-points",{timing:"before",...pb}),1362:e("mounted-combat"),
    1369:e("expert-alchemy"),1377:alternatives("orders","Полководец после продолжительного отдыха",[
        ["tactics","Тактические преимущества",{effects:[
            ["word","Вдохновляющее слово","action"],["cry","Сплочающий клич","reaction"],["initiative","Внезапная атака","special"]
        ].map(([mode,title,slot],i)=>({key:"field-command",mode,title,slot,activity:"genFieldCommand"+i,
            pool:"field-command-"+mode,uses:1,recovery:"10m"}))}],["strategy","Стратегические преимущества",{}]]),1389:{...e("drone"),
        ...alternatives("upgrade","Дроновод · усовершенствование",[
            ["ability","Повышение характеристики",{}],
            ["learned","Освоить сборку разведчика",{replaceAbility:true}],
            ["scout","Подготовлен разведчик за 250 зм",{replaceAbility:true,...e("scout-drone")}]
        ])},1401:e("life-offering"),1408:e("faith-defense",one),1416:e("joint-spells"),
    1430:alternatives("tough","Крепкий",[
        ["fixed","Два хита за уровень",{hpPerLevel:2}],
        ["twice","Один хит и лучшая из двух костей",{hpPerLevel:1,hitDieRolls:2}],
        ["thrice","Лучшая из трёх костей",{hitDieRolls:3}]]),
    1436:e("bonus-spell-limit",pb),
    1441:{choices:[
        ...master("Разбойничье оружие","rogue-weapon",[["stealth","Остаться скрытым"],["grip","Смена хвата"]]).choices,
        ...alternatives("trick","Трюк при критическом попадании",[
            ["damage","Оставить урон",{}],...[
                ["blind","Ослепление"],["disarm","Обезоруживание"],["slow","Уменьшение скорости"],["shove","Пинок"]
            ].map(([trick,label])=>[trick,label,e("rogue-weapon",{trick})])
        ]).choices
    ]},
    1453:{effects:[power("heavy"),{key:"great-weapon-bonus"}]},1458:e("bulky-weapon"),1464:twoOf("Грубое оружие","brute-weapon",[["ambush","Удар исподтишка"],["patient","Выдержка мощи"],
        ["daze","Дезориентация"],["guard","Защитная стойка"]]),
    1472:master("Два оружия","dual-wielder",[["auto","Автоматически в начале хода"],["attack","Атакующий"],["defense","Защитный"]]),
    1480:{choices:[
        ...master("Древковое оружие","polearm-master",[["butt","Атака древком"],["reach","Увеличенная досягаемость"]]).choices,
        ...alternatives("poleReaction","Древковое оружие · реакция",[
            ["enter","Атака при приближении",e("polearm-master",{mode:"enter"})],
            ["guard","Стойка древка",e("polearm-master",{mode:"guard"})]
        ]).choices
    ]},
    1490:styles("Мечи","blade-master",[["finesse","Фехтовальное"],["riposte","Ответ после повышения КД"]],
        [["opportunity","Провоцированные атаки · МУ 1"],["hinder","Провоцированные атаки · Сдержанный 15"],["step","Инициатива и шаг"]],e("blade-master",{mode:"cut"})),
    1501:styles("Круговые атаки","whirlwind",[["careful","Аккуратные атаки"],["single","Одиночный удар"]],
        [["wide","Широкий круговой удар"],["mobile","Мобильный круговой удар"]],e("whirlwind",{mode:"confined"})),1511:e("hunter-master"),1517:{attunementBonus:1},
    1520:styles("Молоты","hammer-master",[["graze","Урон при промахе"],["stagger","Замешательство"]],
        [["push","Передвинуть на 5 футов"],["crush","Сокрушающий удар"]]),
    1532:twoOf("Силовые атаки","force-strike",[["strong","Сильный удар"],["terrain","Крошить-ломать"],["disarm","Выбивание"]]),1538:alternatives("necromancy","Маг смерти",[
        ["attack","Атаки заклинаниями",e("spell-attack",{bonus:1})],
        ["dc","Сложность некромантии",e("school-dc",{school:"nec",bonus:1})]]),
    1548:e("summon-master",{physical:4,flat:20}),1554:e("natural-mastery"),1560:e("rare-poison"),
    1655:e("telekinesis",{...one,ability:"class"}),1662:styles("Топоры","axe-master",[["return","Ловкое метание"],["cleave","Прорубание"]],
        [["wide","Широкий удар"],["press","Натиск"]]),1672:e("chain"),1678:{...e("chain-master",{mode:"bind"}),...master("Цепное оружие","chain-master",[
        ["reach","Досягаемость 5"],["armor","Бонус против доспехов"]])},
    1687:{...e("shield-master"),...master("Спасбросок Ловкости со щитом","shield-save",[
        ["base","Добавить базовые +2"],["replace","Использовать бонус щита вместо Ловкости"]])},1696:e("parry"),
    1701:{effects:[power("ranged"),{key:"long-range"},{key:"reduce-cover",steps:1}]},
    1707:e("multishot"),1713:{militaryImplant:1},1718:e("sidearm"),1724:e("precise-critical"),1729:e("readied"),
    1736:e("courage",pb),1743:e("fire-stream"),1749:e("curse-eater"),1763:alternatives("story","Полевой пропагандист · основной вид урона",[
        ["weak","Дать цели слабость",e("propaganda")],["absorb","Получить поглощение",e("propaganda",{protect:true})]]),
    1770:e("cornered",{bonus:1,uses:1,recovery:"10m"}),1773:twoOf("Размах","sweep",[["flexible","Гибкий размах"],["guard","Защитный вихрь"],
        ["repeat","Широчайший размах"],["whirl","Круговой вихрь"]]),1782:e("bonus-limit",{uses:1,recovery:"10m"}),
    1787:e("reactive-shove",{uses:1,recovery:"sr"}),1796:ritualBook,1802:{mana:[2,3,5,6,7,9,10,11,13],...e("expanded-source")},
    1817:e("demoralize",pb),1824:e("order-attack",{range:30,...pb}),1831:e("supporting-cry",{range:30,...pb}),
    1838:alternatives("duration","Сожжение тела · срок снижения характеристик",[
        ["long","До продолжительного отдыха"],["short","До короткого отдыха"],["minutes","10 минут"],
        ["permanent","До «Полного исцеления» спустя сутки"]].map(([duration,name])=>[duration,name,e("burn-body",{duration})])),1869:e("sentinel"),1875:e("choke"),1882:e("fear-master"),1889:{effects:[
        {key:"infection-control",slot:"bonus",...one},
        {key:"vine-precision",pool:"vine-precision",activity:"vinePrecision001",title:"Удар лозами",slot:"special",...pb}]},
    1898:e("strong-magic",pb),1905:{effects:[power("fusilier")]},1911:e("extra-attack"),1917:e("crossbow-expert"),
    1924:e("extended-hit"),1929:e("scatter"),1934:e("overheat"),1940:e("backswing"),1947:{...e("versatile"),...alternatives("weaponGroup","Группа универсального оружия",[
        ["original","Исходная группа",{}],...[["sword","Мечи"],["axe","Топоры"],["hammer","Молоты"],
            ["rogue","Разбойничье"],["polearm","Древковое"],["chain","Цепное"],["brute","Грубое"]]
            .map(([group,label])=>[group,label,e("versatile-group",{group})])
    ])},
    1953:e("turret-master"),1960:e("elven-accuracy",{abilities:["dex","int","wis","cha"]}),1965:e("titan")
}
