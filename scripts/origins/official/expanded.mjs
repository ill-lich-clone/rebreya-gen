import {feature as f,rule as r,variant,flexible,sizeChoice,skillChoice} from "../fields.mjs"
import {respiration,sight,dark,langs,poison,sunlight,brute,fly,dash,claws,hare} from "./shared.mjs"
import {swim,naturalAC,resilience,markFinding,centaur,minotaur,lizard,tortle,triton,firbolg,fairy,tabaxi,satyr,changeling} from "./peoples.mjs"
import {dragonborn} from "./dragonborn.mjs"

const book=(name,...books)=>variant(books.map(id=>f(id.toLowerCase(),name+" · "+id)))
const strong={asi:{str:2,con:1}}
const multi=[flexible(),sizeChoice()]
const telepathy=f("telepathy","Телепатия")
const imitation=f("mimicry","Имитирование")
const mind=r("mental-discipline","Спокойствие локсодонов",{conditions:["charmed","frightened"]})

export const expanded={
    66:dragonborn,
    67:{...hare,choices:multi},
    68:{asi:{wis:2,cha:1},...langs("quori"),languageChoice:1,resist:["psychic"],features:[
        r("save-advantage","Ментальная дисциплина",{abilities:["wis"]}),telepathy,f("dream","Отделённый от снов")]},
    69:{size:"sm",choices:[flexible()],skillChoice:skillChoice(1,["ins","inv","slt","ste","sur"]),features:[
        r("brave","Бесстрашие"),r("overcome-fear","Преодоление страха",{uses:1,recovery:"lr"}),
        r("taunt","Насмешка",{range:60,ability:"choose",uses:"pb",recovery:"lr"})]},
    70:{asi:{dex:2,wis:1},...langs("auran"),skillChoice:skillChoice(2,["acr","dec","ste","slt"]),
        features:[imitation,f("forgery","Мастер подделок")]},
    71:{asi:{str:2,wis:1},...centaur(),...langs("sylvan"),choices:[book("Кентавр","GGR","MOT")]},
    72:{size:"sm",asi:{dex:2},...sight,...langs("draconic"),features:[sunlight,r("pack-tactics","Тактика стаи"),
        r("grovel","Склонись, съёжься и умоляй",{uses:1,recovery:"sr",range:10})]},
    73:{asi:{con:2},flex:[1],acBonus:1,languageChoice:1,toolChoice:1,skillChoice:skillChoice(),
        features:[{...poison,effects:[...poison.effects,...respiration("none").effects]},r("no-sleep","Отдых стража"),f("integrated","Встроенная защита")]},
    74:{asi:{con:2,str:1},speed:{walk:35},...sight,...langs("leonin"),skillChoice:skillChoice(1,["ath","prc","sur","itm"]),
        features:[claws(4),r("daunting-roar","Устрашающий рёв",{range:10,ability:"con",uses:1,recovery:"sr"})]},
    75:{asi:{str:2,dex:1},...swim,...naturalAC,...langs("aquan"),skills:["ath","prc"],
        features:[r("mental-discipline","Воля Левиафана",{conditions:["frightened","poisoned","charmed","stunned","paralyzed","sleep"]}),
            f("limited","Частичная земноводность",respiration("amphibious"))]},
    76:{asi:{con:2,wis:1},...langs("loxodon"),naturalAC:{base:12,ability:"con"},
        features:[brute,mind,r("trunk","Хобот"),r("keen-smell","Обострённый нюх")]},
    77:{asi:{con:2,wis:1},...langs("draconic"),...lizard()},
    78:{...strong,...minotaur(),...langs("minotaur"),choices:[book("Минотавр","GGR","MOT")]},
    79:{...strong,...langs("orc"),...sight,skillChoice:skillChoice(2,["prc","sur","itm","med","nat","ins","ani"]),
        features:[brute,dash],choices:[book("Орк","VGM","RLW","EGW")]},
    80:{...sight,type:"ooze",choices:multi,resist:["acid"],features:[poison,r("amorphous","Аморфный"),
        f("breathing","Задержка дыхания",respiration("hold",600)),f("shape","Изменение формы")]},
    81:{...sight,choices:[variant([f("ordinary","Полуорк · PH14",{...strong,...langs("orc"),skills:["itm"],
        features:[resilience,r("savage-attacks","Свирепые атаки")]}),markFinding])]},
    84:{asi:{cha:2,dex:1},...langs("sylvan"),...satyr()},
    85:{...dark,choices:multi,skills:["ste"],features:[fly()]},
    86:{asi:{dex:2,cha:1},languageChoice:1,...tabaxi()},
    88:{asi:{str:2,wis:1},...langs("aquan"),...tortle()},
    89:{...sight,...naturalAC,type:"monstrosity",choices:multi,features:[r("chameleon","Панцирь-хамелеон"),
        f("arms","Вторые руки",{hands:4}),r("no-sleep","Бессонное восстановление"),telepathy]},
    90:{asi:{str:1,con:1,cha:1},...langs("primordial"),...triton(),choices:[book("Тритон","VGM","MOT")]},
    91:{asi:{wis:2,str:1},...langs("elvish","giant"),...firbolg()},
    92:{...fairy,choices:[flexible()]},
    93:{speed:{walk:30,climb:30},choices:multi,features:[f("feet","Проворные ноги"),r("glide","Планирование",{reaction:true}),
        r("stone-endurance","Вёрткость хадози",{die:6,ability:"pb",uses:"pb",recovery:"lr"})]},
    94:{asi:{con:2,int:1},...sight,...langs("goblin"),weaponChoice:2,martialOnly:true,armor:["lgt"],choices:[book("Хобгоблин","VGM","RLW")],
        features:[r("saving-face","Сохранить лицо",{cap:5,uses:1,recovery:"sr"})]},
    95:{asi:{cha:2},flex:[1],languageChoice:2,...changeling()}
}
