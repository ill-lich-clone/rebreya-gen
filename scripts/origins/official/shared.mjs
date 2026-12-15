import {feature as f, rule as r, choice, flexible, spell, natural, skillChoice} from "../fields.mjs"

export const sight={senses:{darkvision:60}}
export const dark={senses:{darkvision:120}}
export const langs=(...languages)=>({languages:["common",...languages]})
export const fly=(speed=30,except=["medium","heavy"])=>r("flight","Полёт",{speed,except})
export const poison=r("dwarven-resilience","Устойчивость к яду",{},{resist:["poison"]})
export const sunlight=r("sunlight","Чувствительность к солнечному свету")
export const fey=r("fey-ancestry","Наследие фей")
export const trance=f("trance","Транс")
export const brute=f("powerful-build","Мощное телосложение")
export const respiration=(mode,rounds)=>({effects:[{key:"respiration",mode,...rounds&&{rounds}}]})
export const amphibious=f("amphibious","Амфибия",respiration("amphibious"))
export const perception=f("keen-senses","Обострённые чувства",{skills:["prc"]})
export const deft=r("nimble-escape","Шустрый побег")
export const dash=r("aggressive","Агрессивный")
export const claws=(die=6)=>natural("claws","Когти",die,"slashing")
export const shift=(id,name,at=1)=>r("teleport",name,{range:30,uses:"pb",recovery:"lr",effect:id},{id,at})
export const spellChoice=(id,name,ids,ability="choose")=>choice(id,name,ids.map(([key,label])=>f(key,label,{spells:[spell(key,ability)]})))
export const wizardCantrip=()=>spellChoice("cantrip","Заговор волшебника",[
    ["fire-bolt","Огненный снаряд"],["ray-of-frost","Луч холода"],["shocking-grasp","Электрошок"],
    ["chill-touch","Леденящее прикосновение"],["acid-splash","Брызги кислоты"],["poison-spray","Ядовитые брызги"],
    ["light","Свет"],["mage-hand","Волшебная рука"],["minor-illusion","Малая иллюзия"],
    ["dancing-lights","Пляшущие огоньки"],["mending","Починка"],["message","Сообщение"],
    ["prestidigitation","Фокусы"],["true-strike","Меткий удар"]
],"int")
export const dragonmark=(id,name,ability,skills,magic,list,fields={})=>f(id,name+" · RLW",{
    effects:[{key:"expertise-die",die:4,skills}],spells:magic.map(([key,at,uses])=>spell(key,ability,at,uses??1)),
    extendedSpells:list.split(" "),...fields
})
export const gith=(zerai,modern=false)=>{
    const ability=modern?"choose":zerai?"wis":"int"
    const fields=modern?{slots:true}:{}
    const psionics=f("psionics",zerai?"Псионика гитцераев":"Псионика гитъянки",{spells:[
        spell("mage-hand",ability), spell(zerai?"shield":"jump",ability,3,1,fields),
        spell(zerai?"detect-thoughts":"misty-step",ability,5,1,fields)]})
    return {features:[psionics,...(zerai?[r("mental-discipline","Ментальная дисциплина",{conditions:["charmed","frightened"]})]:
        [f("astral-knowledge",modern?"Астральное знание":"Декадентское мастерство",{skillChoice:skillChoice(),toolChoice:1})])],
        ...(modern?{resist:["psychic"]}:zerai?{asi:{wis:2}}:{asi:{str:2},armor:["lgt","med"],weapons:["shortsword","longsword","greatsword"]})}
}
export const goblin=(modern=false)=>[deft,
    r("fury-small","Ярость мелкого",modern?{uses:"pb",amount:"pb",oncePerTurn:true,recovery:"lr"}:{uses:1,amount:"level",recovery:"sr"}),
    ...(modern?[r("mental-discipline","Наследие фей",{conditions:["charmed"]})]:[])]
export const bugbear=(modern=false)=>[brute,r("long-limbed","Длинные конечности",{reach:5}),
    f("sneaky","Скрытность",{skills:["ste"]}),r("surprise-attack","Внезапное нападение",{mode:modern?"before-turn":"surprised",dice:"2d6"}),
    ...(modern?[r("mental-discipline","Наследие фей",{conditions:["charmed"]})]:[])]
export const goliath=(modern=false)=>({resist:["cold"],skills:["ath"],features:[brute,
    r("stone-endurance","Выносливость камня",{die:12,ability:"con",uses:modern?"pb":1,recovery:modern?"lr":"sr"})]})
export const hare={skills:["prc"],features:[r("initiative","Заячье сердце",{bonus:"pb"}),
    r("lucky-footwork","Сильные ноги",{die:4}),r("rabbit-hop","Кроличий прыжок",{uses:"pb",recovery:"lr"})]}
export function aasimar(modern=false){
    const transform=(id,name,ability)=>f(id,name,{
        ...(!modern?{asi:{[ability]:1}}:{}),
        features:[r("revelation",name,{mode:id,amount:modern?"pb":"level",slot:modern?"bonus":"action",uses:1,recovery:"lr"},{at:3})]})
    return {...sight,resist:["necrotic","radiant"],spells:[spell("light","cha")],
        features:[r("healing-hands","Исцеляющие руки",{amount:modern?"pbd4":"level",uses:1,recovery:"lr"})],
        choices:[...(modern?[flexible()]:[]),choice("revelation",modern?"Небесное откровение":"Разновидность",[
            transform("wings",modern?"Сияющая душа":"Аасимар-защитник","wis"),
            transform("radiance",modern?"Испускание сияния":"Аасимар-каратель","con"),
            transform("shroud",modern?"Саван смерти":"Падший аасимар","str")
        ],modern?3:1)]}
}
