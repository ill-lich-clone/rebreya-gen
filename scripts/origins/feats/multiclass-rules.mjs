import {firearmKinds} from "../weapon-training.mjs"
import {knownInvention} from "../inventions.mjs"
import {oaths} from "./devotions.mjs"
import {effect as e,alternatives,choose} from "./helpers.mjs"

const metaOptions=[
    ["quickened","Ускоренное"],["distant","Далёкое"],["heightened","Непреодолимое"],["careful","Аккуратное"],
    ["empowered","Усиленное"],["extended","Продлённое"],["subtle","Неуловимое"],["twinned","Удвоенное"]
]
const metaChoice=n=>({...alternatives("meta"+n,"Метамагия · "+n,
    metaOptions.map(([key,name])=>[key+"-spell",name+" заклинание",e("metamagic-option",{mode:key+"-spell"})])).choices[0],
    ...n===2&&{distinctFrom:"meta1"}})
const grant=(...keys)=>({effects:keys.map(key=>({key}))})
const magic=(id,ability,...levels)=>({spellChoices:levels.map(level=>({classes:[id],level,ability}))})
const ki=(points,...keys)=>({effects:[{key:"ki",points},...grant(...keys).effects]})
const hunt=max=>max===1?{key:"hunter-mark",uses:1,recovery:"lr"}:{key:"hunter-mark-plus",max}
const hunterBase=alternatives("hunterBase","Базовая характеристика егеря",[
    ["wis","Мудрость",e("hunter-base",{ability:"wis"})],["int","Интеллект",e("hunter-base",{ability:"int"})]
])
const knowledge=alternatives("hunterKnowledge","Расширенные знания",[
    ["explorer","Исследователь природы",e("hunter-explorer")],
    ["languages","Полиглот",{languageChoice:3}],["expert","Компетентность",{expertiseChoice:1}],
    ["skills","Тщательная подготовка · два навыка",choose(2)],
    ["skill-tool","Тщательная подготовка · навык и инструмент",{...choose(),toolChoice:1}],
    ["tools","Тщательная подготовка · два инструмента",{toolChoice:2}],
    ["magic","Углублённая магия",magic("wizard","hunter",0,0)]
])

export const multiclassRules={
    2111:{note:"Затраты на зачарование оружия и доспехов учитываются между боями."},
    2118:{note:"Создание фокусировок и затраты на них учитываются между боями."},
    2126:{note:"Поиск материалов и изготовление снаряжения проходят вне боя."},
    2133:{note:"Переписывание свитков и его стоимость учитываются между боями."},
    2140:{note:"Создание чудесных предметов учитывается между боями."},
    2148:{note:"Для книги и копий предметов нужны известные формулы, время и материалы."},
    1984:e("bardic-inspiration",{uses:1,die:6,recovery:"lr",shortAt:5}),
    1989:{expertiseChoice:1,extraExpertiseAt:10,...grant("jack-of-all-trades","inspiration-plus")},
    1995:grant("countercharm","inspiration-plus"),2000:{secrets:2},
    2004:e("reckless-attack",{uses:2,recovery:"minute"}),2009:{effects:[{key:"initiative-advantage"},{key:"danger-sense"},
        {key:"armor-speed-bonus",bonus:10,except:["heavy"]}]},
    2015:e("critical-dice",{count:1,stages:[16,20]}),2021:e("fighter-resolve"),
    2026:{effects:[{key:"iron-will"},{key:"reb-second-wind",uses:4,recovery:"lr"}]},2031:grant("steel-heart"),
    2037:{...magic("wizard","int",0,0,1),toolChoice:1},2042:magic("wizard","int",2,3),
    2046:e("arcane-recovery"),2050:magic("wizard","int",4,5),
    2055:{...magic("druid","wis",0,1),readOnlyLanguage:"Друидский · чтение и понимание"},2060:e("wild-shape",{uses:1,recovery:"sr"}),
    2065:{effects:[hunt(1)],...hunterBase},2070:{effects:[hunt(2)],walkBonus:5,expertiseChoice:1,...knowledge},
    2076:{effects:[hunt(3),{key:"tireless",uses:"pb",recovery:"lr"}]},
    2081:{effects:[hunt(4),{key:"respite",uses:1,recovery:"lr"}]},
    2087:e("domain-spells",{domain:"life"}),2093:magic("cleric","wis",0),
    2097:{...choose(1,"his","ins","med","per","rel"),...e("cleric-domain",{stage:1})},
    2102:e("cleric-domain",{stage:6}),2106:e("channel-divinity",{uses:1,recovery:"sr"}),
    2165:knownInvention,2170:{expertTools:2,...e("artificer-training")},
    2176:e("flash-of-genius",{uses:"int",recovery:"lr"}),2179:{attunementBonus:2},
    2183:e("invocation"),2190:{effects:[{key:"ki",points:2,uses:2,recovery:"sr"}]},2194:ki(3,"martial-arts","monk-defense"),
    2200:ki(4,"deflect-missiles","slow-fall"),2207:ki(5,"ki-empowered-strikes","evasion"),
    2212:{saveChoice:2,...ki(6,"monk-movement")},2220:e("divine-smite"),2225:e("divine-sense",{uses:"divine",recovery:"lr"}),
    2230:e("lay-on-hands",{uses:"5pb",recovery:"lr"}),2235:e("divine-health"),
    2240:oaths,2246:e("oath-channel",{uses:"half-cha",recovery:"lr"}),2250:e("aura-of-protection",{max:"half-pb",range:10}),
    2254:e("oath-feature"),2258:e("improved-divine-smite"),2262:e("aura-of-protection",{max:"pb",range:30}),
    2267:e("sneak-attack",{die:6,interval:4}),2271:{expertiseChoice:1,extraExpertiseAt:10,...e("cunning-action")},
    2276:grant("uncanny-dodge","evasion","sneak-plus"),2282:{senses:{blindsight:10},...e("reliable-talent")},
    2288:{...e("metamagic",{points:2,uses:2,recovery:"lr"}),choices:[metaChoice(1),metaChoice(2)]},
    2293:{effects:[{key:"metamagic",points:4},{key:"magical-guidance"}]},
    2300:{choices:[
        ...alternatives("gunStyle","Боевой стиль стрелка",[
            ["archery","Стрельба",e("archery",{bonus:"half-pb"})],
            ...[["bandit","Однорукий бандит"],["scatter","Дробовики"],["akimbo","Акимбо"]]
                .map(([mode,label])=>[mode,label,e("gunslinger",{mode})])
        ]).choices,
        ...alternatives("gunTraining","Владение оружием",[
            ...Object.entries(firearmKinds).map(([id,label])=>[id,label,{weapons:[id]}])
        ]).choices
    ]},2306:grant("critical-shot","initiative-advantage"),
    2323:e("sculpt-time",{uses:1,recovery:"lr"})
}
