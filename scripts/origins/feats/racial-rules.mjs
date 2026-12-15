import {rebreyaIndex} from "../rebreya-index.mjs"
import {choice,feature} from "../fields.mjs"
import {spell} from "../fields.mjs"
import {effect as e,skills,choose,one,pb,elementChoices} from "./helpers.mjs"

const ancestors=[["white","Белый","cold"],["bronze","Бронзовый","lightning"],["green","Зелёный","poison"],
    ["gold","Золотой","fire"],["red","Красный","fire"],["brass","Латунный","fire"],["copper","Медный","acid"],
    ["silver","Серебряный","cold"],["blue","Синий","lightning"],["black","Чёрный","acid"]]
const humanoids=()=>rebreyaIndex.filter(row=>row[3]==="humanoid").map(([id,name,doc])=>
    feature("rebreya-"+doc,name,e("grudge",{race:"rebreya-"+doc})))
const kinds={dragon:"Драконы",aberration:"Аберрации",beast:"Звери",celestial:"Небожители",construct:"Конструкты",
    elemental:"Элементали",fey:"Феи",fiend:"Исчадия",giant:"Великаны",humanoid:"Гуманоиды",monstrosity:"Монстры",
    ooze:"Слизи",plant:"Растения",undead:"Нежить"}
const grudge=choice("foe","Заклятые враги",[
    ...Object.entries(kinds).map(([kind,name])=>feature(kind,name,e("grudge",{kind}))),
    feature("pair","Две расы гуманоидов",{choices:[choice("first","Первая раса",humanoids()),
        {...choice("second","Вторая раса",humanoids()),distinctFrom:"first"}]})
])
const god=(id,name,extra)=>feature(id,name,{...extra,...e("holy-path",{god:id})})
const gods=choice("god","Благословение бога",[
    god("storm","Дрохуба",{tools:["smith"],resist:["lightning"]}),
    god("war","Вита",{weaponChoice:1}),
    god("life","Маиши",{skills:["med"]}),
    god("knowledge","Маафира",{skills:["arc"],spellChoice:{level:0,classes:["wizard"],ability:"choose"}}),
    god("nature","Асили",{skills:["nat"],spells:[spell("speak-with-animals","choose",1,0,{ritualOnly:true})]}),
    god("sun","Унгадзе",{skills:["his"],spells:[spell("word-of-radiance","choose")]}),
    god("death","Вуллон",{skills:["med"],spells:[spell("gentle-repose","choose",1,1)]}),
    god("trickery","Масоли",{...elementChoices("skill","Владение",[["dec","Обман"],["game","Игровой набор"]],
        k=>k==="dec"?skills(k):{toolChoice:{count:1,group:"game"}}),
        spellChoice:{level:1,schools:["ill"],ability:"choose",slots:false}})
])
const inherited=(id,name,options)=>({choices:[{...choice(id,name,options),inherited:true}]})
const elemental=grant=>inherited("element","Стихия",["water","fire","earth","air"].map((element,i)=>
    feature(element,["Вода","Огонь","Земля","Воздух"][i],grant(element))))
const heritage=element=>{
    const trait=e("element-blood",{element})
    if(element==="water")return {...trait,conditions:["poisoned"],resist:["poison"]}
    if(element==="fire")return trait
    return {...trait,spells:[spell(element==="air"?"dust-devil":"identify","con",1,1,{dc:"12pb"})]}
}
const legacy=(id,tribe,name,bonus={},cost=pb)=>feature(id,name,{...bonus,...e("giant-legacy",{tribe,...cost})})
const tribe=inherited("tribe","Великанье племя",[
    legacy("skill-advantage","hill","Холмовой",{},{}),
    legacy("stone","stone","Каменный",{senseBonus:{darkvision:60}}),
    legacy("frost","frost","Ледяной"),
    legacy("fire","fire","Огненный",{resist:["fire"]}),
    legacy("flat-skill","cloud","Облачный",{},{uses:"half-up",recovery:"lr"}),
    legacy("contact-damage","storm","Штормовой")
])
const recharge={uses:1,recovery:"10m"}
export const racialRules={
    2332:{upgradeSkills:["itm"],...e("barbs",{damage:"piercing",formula:"1d6"})},
    2338:{resist:["cold","poison"],...e("dwarven-resilience")},
    2344:{spellChoice:{level:0,classes:["druid"],ability:"wis"},
        spells:[spell("longstrider","wis",1,1),spell("pass-without-trace","wis",1,1)]},
    2350:e("fade-away",recharge),2355:e("flight",{speed:"walk",except:["heavy"],encumbrance:true}),
    2358:{naturalAC:{base:13,ability:"dex"},...e("natural-attack",{die:6,type:"slashing"})},
    2364:e("dragon-fear",{pool:"breath"}),2369:{...skills("per","dec"),upgradeOne:["per","dec"]},
    2374:{choices:[grudge]},2381:{note:"Социальная реакция зависит от встречи"},2384:e("dwarven-fortitude"),
    2389:e("second-chance",{uses:1,recovery:"initiative"}),
    2394:{spells:[spell("detect-magic","cha"),spell("levitate","cha",1,1),spell("dispel-magic","cha",1,1)]},
    2399:e("bountiful-luck"),2404:{tools:["tinker"],upgradeTools:["tinker"]},2410:e("human-determination",pb),
    2415:{...choose(),toolChoice:1,languageChoice:1,expertiseChoice:1},
    2420:{languages:["sylvan"],spells:[spell("misty-step","int",1,"pb")]},
    2426:{resist:["fire"],...e("gruumsh",{uses:1,recovery:"manual"})},2453:e("orc-fury",{...pb,dice:2}),
    2459:{spells:[spell("sacred-flame","choose")],choices:[gods]},
    2485:{removeEffects:["revelation"],...e("renounce",{range:30,save:"wis",ability:"class",...pb})},
    2493:{tools:["disg"]},2501:e("improvise"),2508:{...e("goliath-hit"),choices:[choice("blow","Сильный удар · потратить Выносливость камня",[
        feature("power","Дополнительный урон"),...Object.entries({hinder:"Сдержанный 10",disrupt:"Штраф следующей атаке",save:"Помеха спасброску",
            opening:"Бонус первой атаке по цели"}).map(([mode,label])=>feature(mode,label,e("goliath-hit",{mode})))])]},2517:e("goliath-endurance"),
    2523:{choices:[choice("augmentation","Аугментация",[
        feature("nanomachines","Наномашины",e("nanomachines",pb)),
        feature("scanner","Улучшенное зрение",{senses:{darkvision:60},...e("scanner",{range:60,...pb})}),
        feature("strong-frame","Сильное тело",{effects:[{key:"armor-speed"},{key:"strong-frame",...pb}]}),
        feature("universal-shield","Универсальный щит",e("universal-shield")),
        feature("embedded-arm","Встроенное оружие",e("embedded-arm"))
    ])]},2534:{tools:["painter","calligrapher"],toolChoice:{count:1,group:"music"}},
    2540:elemental(element=>e("element-burst",{element,...pb,...element==="fire"&&{uses:2}})),2551:elemental(heritage),2570:{tools:["cartographer"],...e("adventurous")},2577:e("dive",{altitude:20,uses:2,recovery:"lr"}),
    2582:e("reptile-regeneration",{formula:"1d4",bonus:"pb",...one}),
    2587:elementChoices("ancestor","Предок кобольда",ancestors,id=>{
        const damage=ancestors.find(row=>row[0]===id)[2]
        return {effects:[{key:"element-spit",damage,formula:"2d8",slot:"attack",range:15,...pb},
            {key:"chromatic-reaction",types:[damage]}]}
    }),
    2616:e("rampage"),2621:{...choose(1,"acr","ste","slt"),...e("cat-disengage")},
    2627:e("nine-lives",{save:"con",dc:"15-pb",...one}),2632:e("blood-limit",{max:20}),2639:e("blood-limit",{max:8}),
    2647:e("greater-song"),2658:{walkBonus:5,...e("mount-size",pb)},2664:{note:"Маскировка в городе зависит от ситуации"},
    2670:tribe,2688:{conditions:["poisoned","nauseated"],spells:[spell("mirror-image","choose",1,1,{slots:true})],
        spellChoice:{level:1,schools:["ill","div"]}},2695:{note:"У дампира Ребреи нет записи в паке рас. Только импорт готового персонажа.",resist:["necrotic"],...e("dhampir-strike")},2702:e("nephilim-aspects")
}
