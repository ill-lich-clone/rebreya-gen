import {spell,feature,choice} from "../fields.mjs"
import {effect as e, emblems, skills, trained, choose, one, abilityCheck, alternatives,kinds} from "./helpers.mjs"

const incognito={skills:["dec","prf"],circumstance:"impersonation"}
const titles=[
    ["polished-etiquette","Отточенный этикет",e("etiquette")],
    ["aristocratic-charm","Обаяние аристократов",e("aristocratic-charm",{ability:"cha",range:30,...one})],
    ["aristocratic-language","Язык аристократов",{note:"Для толкования намерений аристократов нужен мастер"}],
    ["privilege","Привилегированность",{note:"Социальный статус учитывает мастер"}],
    ["servants","Слуги",{note:"Обслуживающий персонал остаётся вне боя"}],
    ["aristocratic-intrigue","Аристократические интриги",alternatives("intrigue","Аристократические интриги",[["ins","Проницательность",e("flat-skill",{skills:["ins"],bonus:2})],["inv","Расследование",e("flat-skill",{skills:["inv"],bonus:2})]])],
    ["secular-education","Светское образование",{instrumentChoice:1,toolChoice:1,languageChoice:1}],
    ["historical-references","Исторические справки",e("social-history")]
]
function benefits(name,rows,limit,expanded=false){
    return {choices:Array.from({length:limit},(_,i)=>{
        const options=rows.map(row=>feature(...row))
        const optional=i>=2 && !expanded
        if(optional)options.unshift(feature("none","Больше нет"))
        return {...choice(i===0?"benefits":"benefit"+(i+1),name+" · "+(i+1),options),
            shared:"benefits",distinct:true,optional,mainOnly:expanded && i>=2}
    })}
}
const command=[
    ["officer","Репутация военачальника"],["morale","Лидерские качества"],
    ["strategy","Стратегический взгляд"],["doctrines","Военное образование"],
    ["negotiation","Дипломатический талант"],["orders","Тактическая адаптивность"]
].map(([mode,title])=>[mode,title,mode==="doctrines"?{note:"Повторение доктрины решает мастер"}:e("command",{mode})])
const crime=[
    ["contacts","Обманные намерения"],["coercion","Жестокие методы"],["crowd","Скрытые движения"],
    ["search","Поиск точек",{note:"Двухчасовой поиск в городе ведёт мастер"}],
    ["tunnels","Подземная навигация"],["law","Знание законов"],["spy","Шпион"],
    ["disguise","Мастер маскировки",{spells:[spell("disguise-self","int",1,1,{slots:true})]}]
].map(([mode,title,part])=>[mode,title,part??e("criminal-benefits",{mode})])
const armor=[["lgt","Лёгкие доспехи"],["med","Средние доспехи"],["hvy","Тяжёлые доспехи"]]
const craftTypes=[["gear","Снаряжение"],["ammo","Боеприпас"],["potion","Зелье"],["weapon","Оружие"],
    ["armor","Доспех"],["firearm","Огнестрельное оружие"],["attachment","Обвес"],["vehicle","Транспорт"],
    ["instrument","Инструменты"],["implant","Имплант"],["upgrade","Усовершенствование"],["explosive","Взрывчатка"]]
const specialties=craftTypes.map(([id,name])=>feature(id,name,{craftType:id}))
const craft={craftIncome:1,choices:[choice("specialty","Ремесло",[
    feature("sharpen","Заточка оружия",e("artisan-edge")),
    feature("craft","Точечное ремесло",{choices:[
        choice("first","Первый тип снаряжения",specialties),
        {...choice("second","Второй тип снаряжения",specialties),distinctFrom:"first"}
    ]})
])]}
const politics=benefits("Преимущества должности",[
    ["speech","Публичные выступления",e("politician",{mode:"speech"})],
    ["network","Социальные сети",e("politician",{mode:"network"})],
    ["opinion","Манипуляция мнением",{note:"Влияние на собеседников определяет мастер."}],
    ["work","Разнорабочий",{languageChoice:1,toolChoice:{group:"artisan",count:1},instrumentChoice:1}],
    ["history","Опыт старших поколений",e("politician",{mode:"history"})],
    ["agents","Агентская сеть",{note:"Найм до пяти советников и их работу учитывают вне боя."}]
],6)
export const minorRules={
    48:{note:"Изготовление немагического предмета требует ритуала и оплаты до боя."},
    144:{note:"Другую биографию и поддельные документы проверяет мастер."},
    157:{...e("planar-guide"),note:"Отметьте изученные планы у мастера. Для навигации нужен известный план."},
    169:{note:"Сведения о незнакомом городе появляются при сборе слухов."},
    181:{note:"Заранее купленное снаряжение определяют до начала боя."},
    342:alternatives("partner","Напарники · совместная работа",[
        ["brewer","Варщик",{note:"Без Опытного алхимика доступна только совместная варка. Нужен Химик любитель."}],
        ["expert","Гениальный алхимик",{note:"Без Опытного алхимика доступно только совместное создание зелий."}]
    ]),
    347:{...e("astronomy"),...alternatives("moon","Знак звёзд · фаза луны",[
        ["inactive","Фаза не совпадает или неизвестна",{}],
        ["active","Выбранная неделя",e("star-sign",{uses:"pb",recovery:"lr"})]
    ])},
    357:{note:"Зачарование и накопление опыта происходят между боями."},
    378:politics,
    408:alternatives("ink","Готовые татуировки на себе · 25 зм за каждую",[
        ["0","Без подготовки",{note:"Чернила и нанесение оплачиваются перед боем."}],
        ...[1,2,3,4,5,6].map(n=>[String(n),n+" шт. · "+(25*n)+" зм",{minPB:n,...e("ink",{uses:n,recovery:"manual"})}])
    ]),
    421:{note:"Работа талисманов и очищение от жетонов требуют данных о ритуале."},
    497:{note:"Опрос духов проходит при сборе слухов."},
    509:{...e("fishing"),note:"Для добычи пищи нужно подходящее место."},
    542:{note:"Патроны создают во время отдыха. В бою доступен только готовый запас."},
    552:{note:"Рабочий день ремесленника длится до 12 часов."},
    577:{...e("merchant"),note:"Согласование цены и торговля проходят вне боя."},
    36:e("provoke",{slot:"bonus-or-attack"}),
    41:alternatives("climate","Адаптация",[["cold","Холод",{climate:"cold"}],["heat","Жара",{climate:"heat"}]]),
    54:trained("acr",e("acrobat",{dc:15})),
    64:{tools:["alchemist"]},
    71:benefits("Преимущества титула",titles.map(([id,...args])=>["aristokratichnost-"+id,...args]),6),
    83:e("skill-advantage",incognito),88:e("rise-safe",{cost:5}),95:e("hide-components"),
    100:e("grappler"),106:e("vocabulary"),111:e("grapple-size",{steps:2}),117:e("quick-prepare",{uses:1,recovery:"sr"}),
    123:{walkBonus:5},126:e("crawl"),129:e("passive",{skills:["prc","inv"],bonus:"pb"}),
    134:{upgradeSkills:["ani"],vehicleChoice:1},139:{...e("perceptive"),note:"Подсказка после провала остаётся за мастером"},
    151:{spells:[spell("alarm","wis",1,1)],note:"Сбор припасов и знание карт решает мастер"},
    163:{tools:["cook"],choices:[choice("meal","Гурман · блюдо после отдыха",[
        feature("no","Без особого блюда"),feature("self","Съел сам",e("gourmet",{recipient:"self"})),
        feature("ally","Отдал одному союзнику",e("gourmet",{recipient:"ally"}))
    ],4)]},187:skills("per"),
    193:{effects:[{key:"natural-attack",die:4,type:"bludgeoning",brawl:true},{key:"brawler"}],weapons:["improvised"]},
    200:trained("ani",e("command-beast")),206:e("steady-athlete"),212:{modificationPoints:"pb"},
    218:e("covering-fire"),223:alternatives("chargeKind","Отдельное владение",[
        ["hand","Ручная взрывчатка",{customTraining:"Ручная взрывчатка"}],
        ["placed","Установочная взрывчатка",{customTraining:"Установочная взрывчатка"}]
    ]),230:e("stone-history"),235:{...e("lawyer"),note:"Знание местного права определяет мастер"},
    241:{...alternatives("armor","Следующее владение",armor.map(([id,label])=>["znatok-dospehov-"+id,label,{armor:[id]}])),nextArmor:true},
    248:{...e("legend"),note:"Сведения об особом противнике определяет мастер",choices:[1,2,3].map(n=>({
        ...choice("legend"+n,"Знаток легенд · группа "+n,[feature("none","Без дополнительных групп"),
            ...Object.entries(kinds).map(([kind,name])=>feature(kind,name,e("legend",{kind})))]),
        shared:"legend",mainOnly:true,optional:true,distinct:true
    }))},255:{armor:["shl"]},259:alternatives("banner","Готовое знамя",[
        ["none","Без знамени",{}],...emblems.flatMap(([mode,title])=>[false,true].map(hand=>
            [mode+(hand?"-hand":"-back"),title+(hand?" · в руке":" · за спиной"),e("banner",{mode,hand})]))]),271:e("initiative-swap",{distance:3}),
    277:e("dungeon"),284:e("perform"),290:e("historic-help"),295:e("book-check",{bonus:2}),
    301:e("root-magic",one),306:e("combat-hardening",{amount:"cond4",...one}),313:e("steal"),317:e("lunge",{reach:5}),
    321:{tools:["disg"]},330:{weaponChoice:4,masterTraining:true},334:e("round-up"),337:e("rest-medic"),
    371:alternatives("materials","Баррикада · подручные материалы",[
        ["absent","Наличие не подтверждено",{}],["available","Хватит на одну баррикаду",e("barricade",{uses:1,recovery:"manual"})]]),388:benefits("Воинское звание",command,4),399:craft,416:{trainingMultiplier:1.5},
    428:{...choose(),toolChoice:{count:1,group:"artisan"},instrumentChoice:1,languageChoice:1},431:e("memory"),436:e("tandem-help",{range:10}),
    442:e("sweet-lie"),447:{hpBonus:-1},455:benefits("Криминал",crime,4,true),469:e("defer-concentration"),
    473:e("recover-flight",{ac:-2}),478:e("religious-social"),485:e("air-jump"),
    491:trained("inv",e("quick-search")),502:e("conscious-dying"),516:e("lethal",{amount:"pb"}),
    519:e("wall-jump"),525:e("shove",{distance:10}),531:e("stealth-move",{distance:15}),
    536:e("sweet-words"),547:e("hit-die-floor"),556:e("safe-attack"),560:e("tool-dabbler"),
    564:{...e("telepathy"),spells:[spell("detect-thoughts","choose",1,1,{componentless:true})]},570:skills("rel"),582:e("convince",{uses:1,recovery:"10m"}),586:e("strength-intimidation"),
    592:e("interactions",{count:2}),595:e("shoot-prone"),598:e("chemistry"),
    604:e("silver-speech"),607:e("calm-mind"),
    612:{senseBonus:{darkvision:30},...e("mental-discipline",{conditions:["blinded"]})},
    618:{expertiseChoice:1,includeTools:true},623:e("quick-attune"),628:trained("ins",e("empathy")),633:{languageChoice:3}
}
