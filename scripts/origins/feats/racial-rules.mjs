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
    2426:{resist:["fire"],...e("gruumsh")},2453:e("orc-fury",{...pb,dice:2}),
    2459:{spells:[spell("sacred-flame","choose")],...e("holy-path")},
    2485:{removeEffects:["revelation"],...e("renounce",{range:30,save:"wis",ability:"class",...pb})},
    2493:{tools:["disg"]},2501:e("improvise"),2508:e("goliath-hit"),2517:e("goliath-endurance"),
    2523:e("augmentation"),2534:{tools:["painter","calligrapher"],toolChoice:{count:1,group:"music"}},
    2540:e("element-burst"),2551:e("element-blood"),2570:e("adventurous"),2577:e("dive",{altitude:20}),
    2582:e("reptile-regeneration",{formula:"1d4",bonus:"pb",...one}),
    2587:elementChoices("ancestor","Предок кобольда",ancestors,id=>{
        const damage=ancestors.find(row=>row[0]===id)[2]
        return {effects:[{key:"element-spit",damage,formula:"2d8",slot:"attack",range:15,...pb},
            {key:"chromatic-reaction",types:[damage]}]}
    }),
    2616:e("rampage"),2621:{...choose(1,"acr","ste","slt"),...e("cat-disengage")},
    2627:e("nine-lives",{save:"con",dc:"15-pb",...one}),2632:e("blood-limit",{max:20}),2639:e("blood-limit",{max:8}),
    2647:e("greater-song"),2658:e("mount-size"),2664:{note:"Маскировка в городе зависит от ситуации"},
    2670:e("giant-legacy"),2688:{conditions:["poisoned","nauseated"],spells:[spell("mirror-image","choose",1,1,{slots:true})],
        spellChoice:{level:1,schools:["ill","div"]}},2695:{note:"У дампира Ребреи нет записи в паке рас. Только импорт готового персонажа.",resist:["necrotic"],...e("dhampir-strike")},2702:e("nephilim-aspects")
}
