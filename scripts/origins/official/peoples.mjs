import {feature as f,rule as r,choice,variant,spell,natural,skillChoice} from "../fields.mjs"
import {respiration,sight,claws,brute,fly,amphibious,fey,trance,perception,dragonmark} from "./shared.mjs"

export const swim={speed:{walk:30,swim:30}}
export const naturalAC={naturalAC:{base:13,ability:"dex"}}
export const originSpell=(id,ability,at=1,fields={})=>spell(id,ability,at,1,{slots:ability==="choose",...fields})
export const resilience=r("relentless-endurance","Непоколебимая стойкость",{uses:1,recovery:"lr"})
export const markFinding=dragonmark("finding","Метка поиска","wis",["prc","sur"],[["hunters-mark"],["locate-object",3]],
    "faerie-fire longstrider locate-animals-or-plants locate-object clairvoyance speak-with-plants divination locate-creature commune-with-nature",
    {...sight,asi:{wis:2,con:1},languages:["orc"]})
export const centaur=(modern=false)=>({type:"fey",speed:{walk:40},
    skillChoice:skillChoice(1,["ani","med","nat","sur"]),features:[
        r("charge","Разбег",{distance:30}),f("equine","Лошадиное телосложение"),natural("hooves","Копыта",modern?6:4,"bludgeoning")]})
export const minotaur=(modern=false)=>({features:[natural("horns","Рога",6,"piercing"),
    r("goring-rush","Пронзающий натиск"),r("hammering-horns","Сокрушительные рога",{distance:10}),
    modern?f("maze","Зов лабиринта"):f("presence","Впечатляющий вид",{skillChoice:skillChoice(1,["itm","per"])})]})
export const lizard=(modern=false)=>({...swim,...naturalAC,skillChoice:skillChoice(2,["ani","nat","prc","ste","sur"]),
    features:[natural("bite","Укус",6,"piercing"),f("breath","Задерживание дыхания",respiration("hold",150)),
        r("hungry-jaws","Голодная пасть",{amount:modern?"pb":"con",uses:modern?"pb":1,recovery:modern?"lr":"sr"}),
        ...(modern?[]:[f("artisan","Умелый ремесленник")])]})
export const tortle=(modern=false)=>({naturalAC:{base:17,fixed:true},noArmor:true,
    ...(modern?{skillChoice:skillChoice(1,["ani","med","nat","prc","ste","sur"])}:{skills:["sur"]}),
    features:[claws(modern?6:4),f("breath","Задерживание дыхания",respiration("hold",600)),r("shell","Панцирная защита",{ac:4,saveAdvantage:["str","con"]})]})
export const triton=(modern=false)=>{
    const ability=modern?"choose":"cha"
    return {...sight,...swim,resist:["cold"],features:[amphibious,f("sea","Посланник моря")],
        spells:[originSpell("fog-cloud",ability),originSpell("gust-of-wind",ability,3),
            originSpell(modern?"water-walk":"wall-of-water",ability,5)]}
}
export const firbolg=(modern=false)=>({spells:["detect-magic","disguise-self"].map(id=>originSpell(id,modern?"choose":"wis",1,{recovery:modern?"lr":"sr"})),
    features:[brute,f("nature","Язык зверей и листвы"),r("hidden-step","Незримая поступь",{uses:modern?"pb":1,recovery:modern?"lr":"sr"})]})
export const fairy={type:"fey",size:"sm",features:[fly()],spells:[spell("druidcraft","choose"),
    originSpell("faerie-fire","choose",3),originSpell("enlarge-reduce","choose",5)]}
export const tabaxi=(modern=false)=>({...sight,speed:{walk:30,climb:modern?30:20},skills:["prc","ste"],
    features:[claws(modern?6:4),r("feline-agility","Кошачье проворство")]})
export const satyr=(modern=false)=>({type:"fey",speed:{walk:35},skills:["per","prf"],toolChoice:{count:1,group:"music"},
    features:[natural("ram","Таран",modern?6:4,"bludgeoning"),r("magic-resistance","Сопротивление магии",{spellsOnly:modern}),
        r("mirthful-leaps","Зрелищные прыжки",{die:8})]})
export const yuan=(modern=false)=>{
    const a=modern?"choose":"cha"
    return {...sight,...(modern?{resist:["poison"]}:{immune:["poison"],conditions:["poisoned"]}),
        features:[r("magic-resistance","Сопротивление магии",{spellsOnly:modern}),
            ...(modern?[r("dwarven-resilience","Сопротивление яду")]:[])],
        spells:[spell("poison-spray",a),spell("animal-friendship",a,1,0,{target:"snake"}),originSpell("suggestion",a,3)]}
}
export const changeling=(modern=false)=>({type:modern?"fey":"humanoid",skillChoice:skillChoice(2,
    ["dec","ins","itm","per",...(modern?["prf"]:[])]),features:[f("shape","Перевёртыш")]})
export const elfBase={...sight,features:[fey,trance,perception]}
export function eladrin(modern=false){
    return {choices:[choice("season","Время года",[["winter","Зима"],["spring","Весна"],["summer","Лето"],["autumn","Осень"]]
        .map(([id,name])=>f(id,name,{features:[r("teleport","Фейский шаг",{effect:id,range:30,uses:modern?"pb":1,
            ability:"cha",recovery:modern?"lr":"sr",damage:modern?"pb":"cha"})]})))]}
}
export const raven=(modern=false)=>({resist:["necrotic"],features:[
    r("teleport","Благословение Королевы воронов",{effect:"raven",range:30,uses:modern?"pb":1,recovery:"lr"})]})
export function shifter(modern=false){
    const option=(mode,name,asi,skill)=>f(mode,name,{...(modern?{}:{asi,skills:[skill]}),
        features:[r("shifting","Смена формы",{mode,modern,uses:modern?"pb":1,recovery:modern?"lr":"sr"})]})
    return {...sight,...(modern?{skillChoice:skillChoice(1,["acr","ath","itm","sur"])}:{}),
        choices:[variant([option("bear","Зверошкур",{con:2,str:1},"ath"),option("fang","Длиннозуб",{str:2,dex:1},"itm"),
            option("swift","Быстроног",{dex:2,cha:1},"acr"),option("wild","Дикий охотник",{wis:2,dex:1},"sur")])]}
}
