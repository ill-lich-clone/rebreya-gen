import {rebreyaIndex} from "./rebreya-index.mjs"
import {feature as f, rule as r, choice, variant, flexible, sizeChoice, spell} from "./fields.mjs"
import {mythicOrigins} from "./mythic.mjs"

const pb={uses:"pb",recovery:"lr"}
const once={uses:1,recovery:"lr"}
const resilience={key:"reb-endurance",amount:"2level",onAllyDeath:true,...once}
const skin={key:"dwarven-resilience"}
const dark={senses:{darkvision:60}}
const lightClaws=(die=4)=>({effects:[{key:"natural-attack",die,type:"slashing",upgrade:true}]})
const controls=(...conditions)=>({key:"mental-discipline",conditions})
const use=(key,params={})=>({effects:[{key,...params}]})
const choiceSpell=(id,name,spells)=>choice(id,name,spells.map(([key,title])=>f(key,title,{spells:[spell(key,"choose",1,1)]})))

function dragonColors(){
    return choice("color","Вид дракона",[
        ["white","Белый","cold"],["bronze","Бронзовый","lightning",true],["green","Зелёный","poison"],
        ["gold","Золотой","fire"],["red","Красный","fire"],["brass","Латунный","fire",true],
        ["copper","Медный","acid",true],["silver","Серебряный","cold"],["blue","Синий","lightning",true],
        ["black","Чёрный","acid",true]
    ].map(([id,name,damage,line])=>f(id,name,{resist:[damage],effects:[{key:"breath",...pb,damage,
        slot:"attack",ability:"class",scaling:"pb-con",shape:line?"line":"cone",range:line?30:15,
        save:["poison","cold"].includes(damage)?"con":"dex"}]})))
}
const elements=[
    ["water","Гидрогении","aquan","cold",{effects:[{key:"hinder",distance:5}]}],
    ["earth","Геогении","terran","bludgeoning",use("stone-guard",{ac:2})],
    ["fire","Пирогении","ignan","fire",use("fire-retaliation",{amount:"pb"})],
    ["air","Аэрогении","auran","slashing",{speed:{walk:40},effects:[{key:"earth-walk"}]}]
]
const elementChoice=choice("element","Стихийное пробуждение",elements.map(([id,name,language,damage,extra])=>
    f(id,name,{languages:[language],...extra,effects:[...extra.effects,{key:"absorb",amount:"pb",damage}]})))

const races={
    "ааракокры":g=>({features:[g(1,use("flight",{speed:"walk",except:["medium","heavy"]})),g(2,lightClaws(6)),g(3,use("agile-movement"))]}),
    "багбиры":g=>({features:[g(1,use("long-limbed",{reach:5})),g(2),g(3,use("surprise-attack",{mode:"once-per-target",dice:"2d6"}))]}),
    "высшие-эльфы":g=>({features:[g(1,use("extra-slot",{min:1,max:8,offset:-1})),g(2,dark),g(3,{effects:[controls("charmed")]})]}),
    "гении":g=>({languageChoice:0,features:[g(1,{choices:[elementChoice]}),g(2),g(3)]}),
    "гноллы":g=>({features:[g(1,use("solidarity",{...pb,range:120,penalty:5})),g(2,dark),g(3,use("escape",{cost:5,help:true}))]}),
    "гномы":g=>({features:[g(1,{choices:[choice("save","Владение спасброском",[
        f("int","Интеллект",{saves:["int"]}),f("wis","Мудрость",{saves:["wis"]}),f("cha","Харизма",{saves:["cha"]})])]}),
        g(2,use("pursue-rank",{distance:10})),g(3,dark)]}),
    "гоблины":g=>({features:[g(1,use("fury-small",{...pb,amount:"2pb",oncePerTurn:true})),g(2,dark),g(3,use("nimble-escape"))]}),
    "голиафы":g=>({features:[g(1,use("absorb",{amount:"pb"})),g(2,{resist:["cold"]}),g(3)]}),
    "грунги":g=>({languages:["common","grung"],languageChoice:0,features:[
        g(1,{immune:["poison"],conditions:["poisoned"]}),g(2,use("poison-skin",{ability:"class",damage:"2d4",...pb})),
        g(3,use("jump",{distance:25})),f("water","Зависимость от воды")]}),
    "дварфы":g=>({asi:{con:2},flex:[{amount:1,abilities:["str","wis"]}],features:[
        g(1,{choices:[choice("tribe","Дварфийское племя",[
            g(2,{armor:["lgt","med"],repeatFlex:1,effects:[{key:"armor-speed"}]}),g(3,{hpPerLevel:2})])]}),
        g(4,dark),g(5,{resist:["poison"],effects:[skin]})]}),
    "драконорождённые":g=>({features:[g(1,{choices:[dragonColors()]}),g(2),g(3,use("rank-checks",{skills:["itm","per"]}))]}),
    "дроу":g=>({features:[g(1,use("quick-poison")),g(2,{senses:{darkvision:120}}),g(3,{spells:[spell("faerie-fire","cha",1,1)]})]}),
    "железорождённые":g=>({asi:{con:2},flex:[1],choices:[sizeChoice()],features:[
        g(1,{modificationPoints:"2pb",compatibility:2}),g(2),g(3,{effects:[{key:"immutable"},{key:"respiration",mode:"none"}]}),g(4,{resist:["poison"],effects:[skin,controls("nauseated")]})]}),
    "кирисан":g=>({features:[g(1,{at:3,choices:[choice("path","Небесное откровение",["shroud","radiance","wings"].map((mode,i)=>
        g(i+2,use("revelation",{mode,amount:"level",slot:"bonus",initiative:true,flight:10,reb:true,...pb}))),3)]}),
        g(5,{resist:["radiant","necrotic"]}),g(6,use("healing-hands",{amount:"pbd4",slot:"bonus",...once}))]}),
    "кобольды":g=>({flex:[2],features:[g(1,use("pack-tactics")),g(2,dark),g(3,use("grovel",{range:10,uses:1,recovery:"10m"}))]}),
    "лесные-эльфы":g=>({asi:{dex:2},flex:[1],features:[
        g(1,{effects:[{key:"archer",amount:"pb",...pb},{key:"reduce-cover",steps:1}]}),g(2,use("fey-ancestry")),g(3,dark)]}),
    "люди":g=>({flex:[],humanFeat:true,kingdomLanguage:true,choices:[choice("scores","Повышение характеристик",[
        f("single","Одна +2",{flex:[2]}),f("two","Две разные +1",{flex:[1,1]})])],features:[g(1),g(2),
        g(3,{choices:[choice("people","Народность людей",[
            g(4,{toolChoice:1}),g(5),g(6,use("terrain-speed",{terrain:"sand",bonus:10})),
            g(7,use("recover-exhaustion",once)),g(8,use("expertise-die",{die:6,skills:["music"]}))])]})]}),
    "людоящеры":g=>({size:"med",features:[g(1,{effects:[
        {key:"natural-attack",die:6,type:"piercing",ability:"str"},{key:"hungry-jaws",amount:"dice",penetration:2,...pb}]}),
        g(2,lightClaws()),g(3)]}),
    "морские-эльфы":g=>({flex:[],choices:[flexible()],features:[g(1),g(2,{speed:{swim:"walk"}}),g(3,dark)]}),
    "орки":g=>({features:[g(1,{effects:[resilience]}),g(2,use("adrenaline",pb)),g(3,dark)]}),
    "полуорки":g=>({asi:{str:2},flex:[1],languages:["common","orc"],features:[g(1,{effects:[resilience]}),g(2,use("critical-dice",{count:1})),g(3,dark)]}),
    "полурослики":g=>({size:"sm",features:[g(1,use("lucky")),g(2,use("halfling-nimbleness")),g(3,{resist:["poison"],effects:[skin]})]}),
    "полуэльфы":g=>({flex:[2,1,1],features:[g(1,use("jack-of-all-trades")),g(2),g(3,dark)]}),
    "синтеты":g=>({inherit:true,flex:[],languageChoice:0,features:[g(1,{modificationPoints:"2pb",compatibility:1}),
        g(2,{resist:["lightning","thunder"]}),g(3,{effects:[controls("charmed","frightened")]})]}),
    "табакси":g=>({features:[g(1,use("feline-agility")),g(2,lightClaws()),g(3,dark)]}),
    "таргулы":g=>({features:[g(1,{choices:[variant([
        g(2,use("flame-trail",{...once,amount:"pb"})),
        g(3,{choices:[choiceSpell("fire","Отмеченный плетением · Огонь",[
            ["scorching-ray","Палящий луч"],["flaming-sphere","Пылающий шар"],["aganazzars-scorcher","Пекло Аганаззара"]]),
            choiceSpell("free","Заклинание 1-го уровня",[
                ["magic-missile","Волшебная стрела"],["burning-hands","Огненные ладони"],["thunderwave","Волна грома"],
                ["guiding-bolt","Направляющий снаряд"],["healing-word","Лечащее слово"],["cure-wounds","Лечение ран"],
                ["fog-cloud","Туманное облако"],["entangle","Опутывание"],["grease","Скольжение"]])]}),
        r("flight","Древний",{speed:"walk",except:[]},{at:3,id:"ancient"})])]}),
        g(4,{resist:["fire"]}),g(5,dark)]}),
    "тортлы":g=>({noArmor:true,features:[g(1,{naturalAC:{base:16,halfPB:true,fixed:true},
        effects:[{key:"shell",cover:0.75,ac:5}]}),g(2,lightClaws()),g(3,use("rise-safe"))]}),
    ...mythicOrigins
}

export const rebreyaFeatures=[]
export const rebreyaRaces=rebreyaIndex.map(([mainId,name,packId,type,size,walk,vision,languages,languageChoice,racialFeats,items])=>{
    const assigned=new Set()
    // g(n) is local to this fixed row. External lookups always use stable composite keys or Item ids.
    function grant(n,fields={}){
        const [id,key,label]=items[n-1]
        const feat={id,packId:id,mainId:mainId+"::"+key,raceId:mainId,name:label,...fields}
        if(!assigned.has(n))rebreyaFeatures.push(feat)
        assigned.add(n)
        return feat
    }
    const rules=races[mainId](grant)
    for(let n=1;n<=items.length;n++)if(!assigned.has(n))grant(n,{status:"legacy"})
    return {id:"rebreya-"+packId,name,mainId,packId,type,size,speed:{walk},senses:vision?{darkvision:vision}:{},
        languages,languageChoice,racialFeats,flex:[2,1],...rules}
})
