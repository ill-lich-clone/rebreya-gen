import {feature as f,rule as r,choice,variant,flexible,sizeChoice,spell,skillChoice,freeFeat,natural} from "../fields.mjs"
import {respiration,sight,dark,langs,fly,poison,sunlight,fey,amphibious,wizardCantrip,dragonmark} from "./shared.mjs"
import {markFinding,elfBase,raven,eladrin,shifter,yuan,originSpell} from "./peoples.mjs"

const legacy=(cantrip,third,fifth,ability="cha",level=1)=>[
    spell(cantrip,ability),spell(third,ability,3,1,{level}),spell(fifth,ability,5,1)]
const elvenWeapons=["longsword","shortsword","longbow","shortbow"]
const mask=r("mask-of-wild","Маскировка в дикой местности")
const drowMagic=legacy("dancing-lights","faerie-fire","darkness")
const elf={...elfBase,...langs("elvish"),asi:{dex:2},choices:[variant([
    f("high","Высший эльф",{asi:{int:1},weapons:elvenWeapons,languageChoice:1,choices:[wizardCantrip()]}),
    f("wood","Лесной эльф",{asi:{wis:1},weapons:elvenWeapons,speed:{walk:35},features:[mask]}),
    f("drow","Тёмный эльф (дроу)",{asi:{cha:1},...dark,weapons:["rapier","shortsword","handcrossbow"],features:[sunlight],spells:drowMagic}),
    f("sea","Морской эльф · MTF",{asi:{con:1},speed:{swim:30},features:[amphibious],languages:["aquan"],
        weapons:["spear","trident","lightcrossbow","net"]}),
    f("shadar","Шадар-кай · MTF",{asi:{con:1},...raven()}),
    f("eladrin","Эладрин · MTF",{asi:{cha:1},...eladrin()}),
    dragonmark("shadow","Метка тени","cha",["prf","ste"],[["minor-illusion",1,0],["invisibility",3]],
        "disguise-self silent-image darkness pass-without-trace clairvoyance major-image greater-invisibility hallucinatory-terrain mislead",{asi:{cha:1}}),
    f("pallid","Бледный эльф · EGW",{asi:{wis:1},effects:[{key:"skill-advantage",skills:["inv","ins"]}],
        spells:[spell("light","wis"),spell("sleep","wis",3,1),spell("invisibility","wis",5,1,{self:true})]})
])]}
const halfScores={asi:{cha:2},flex:[1,1]}
const halfElf={...sight,...langs("elvish"),features:[fey],languageChoice:1,choices:[variant([
    f("ordinary","Полуэльф · PH14",{...halfScores,skillChoice:skillChoice(2)}),
    f("faerun","Полуэльф Фаэруна · SCAG",{...halfScores,choices:[choice("heritage","Наследие",[
        f("weapons","Владение эльфийским оружием",{weapons:elvenWeapons}),f("fleet","Быстрые ноги",{speed:{walk:35}}),
        mask,f("high","Заговор",{choices:[wizardCantrip()]}),f("drow","Магия дроу",{spells:drowMagic}),
        f("sea","Морское наследие",{speed:{swim:30}})])]}),
    dragonmark("detection","Метка обнаружения","int",["ins","inv"],[["detect-magic"],["detect-poison-and-disease"],["see-invisibility",3]],
        "detect-evil-and-good detect-poison-and-disease detect-thoughts find-traps clairvoyance nondetection arcane-eye divination legend-lore",
        {asi:{wis:2},flex:[1]}),
    dragonmark("storm","Метка бури","cha",["acr","navigator"],[["gust",1,0],["gust-of-wind",3]],
        "feather-fall fog-cloud gust-of-wind levitate sleet-storm wind-wall conjure-minor-elementals control-water conjure-elemental",
        {asi:{cha:2,dex:1},resist:["lightning"]})
])]}
const halfling={asi:{dex:2},...langs("halfling"),size:"sm",speed:{walk:25},features:[
    r("lucky","Везучий"),r("brave","Храбрый"),r("halfling-nimbleness","Проворство полуросликов")],
    choices:[variant([
        f("stout","Коренастый",{asi:{con:1},features:[poison]}),
        f("lightfoot","Легконогий",{asi:{cha:1},features:[r("naturally-stealthy","Естественная скрытность")]}),
        f("ghostwise","Призрачный · SCAG",{asi:{wis:1},features:[f("silent","Бесшумная речь")]}),
        f("lotusden","Лотосденский · EGW",{asi:{wis:1},features:[r("timberwalk","Блуждание по лесу")],
            spells:legacy("druidcraft","entangle","spike-growth","wis")}),
        dragonmark("healing","Метка исцеления","wis",["med","herb"],[["cure-wounds"],["lesser-restoration",3]],
            "cure-wounds healing-word lesser-restoration prayer-of-healing aura-of-vitality mass-healing-word aura-of-life aura-of-purity greater-restoration",{asi:{wis:1}}),
        dragonmark("hospitality","Метка гостеприимства","cha",["per","brewer","cook"],[["prestidigitation",1,0],["purify-food-and-drink"],["unseen-servant"]],
            "goodberry sleep aid calm-emotions tiny-hut create-or-destroy-water aura-of-purity private-sanctum hallow",{asi:{cha:1}})
    ])]}

const infernal=legacy("thaumaturgy","hellish-rebuke","darkness","cha",2)
function devil(id,name,stat,a,b,c,level){
    return f(id,name+" · MTF",{asi:{cha:2,[stat]:1},spells:legacy(a,b,c,"cha",level)})
}
const tiefling={...sight,...langs("infernal"),resist:["fire"],choices:[variant([
    f("original","Тифлинг · PH14",{asi:{int:1,cha:2},spells:infernal}),
    f("faerun","Тифлинг Фаэруна · SCAG",{choices:[
        choice("stats","Происхождение",[f("default","Обычное",{asi:{int:1,cha:2}}),f("feral","Звероподобный",{asi:{dex:2,int:1}})]),
        choice("gift","Наследие",[f("default","Дьявольское наследие",{spells:infernal}),
            f("tongue","Дьявольский язык",{spells:legacy("vicious-mockery","charm-person","enthrall","cha",2)}),
            f("fire","Адское пламя",{spells:legacy("thaumaturgy","burning-hands","darkness","cha",2)}),
            f("wing","Крылатый",{features:[fly(30,["heavy"])]})])]}),
    devil("asmodeus","Асмодей","int","thaumaturgy","hellish-rebuke","darkness",2),
    devil("baalzebul","Вельзевул","int","thaumaturgy","ray-of-sickness","crown-of-madness",2),
    devil("glasya","Гласия","dex","minor-illusion","disguise-self","invisibility"),
    devil("dispater","Диспатер","dex","thaumaturgy","disguise-self","detect-thoughts"),
    devil("zariel","Зариэль","str","thaumaturgy","searing-smite","branding-smite",2),
    devil("levistus","Левистус","con","ray-of-frost","armor-of-agathys","darkness",2),
    devil("mammon","Маммон","int","mage-hand","floating-disk","arcane-lock"),
    devil("mephistopheles","Мефистофель","int","mage-hand","burning-hands","flame-blade",2),
    devil("fierna","Фьёрна","wis","friends","charm-person","suggestion",2)
])]}
const human={languageChoice:1,choices:[variant([
    f("human","Человек · PH14",{asi:{str:1,dex:1,con:1,int:1,wis:1,cha:1}}),
    f("variant","Человек, альтернативный · PH14",{flex:[1,1],skillChoice:skillChoice(),choices:[freeFeat()]}),
    markFinding,
    dragonmark("handling","Метка ухода","wis",["ani","nat"],[["animal-friendship"],["speak-with-animals"]],
        "animal-friendship speak-with-animals beast-sense calm-emotions beacon-of-hope conjure-animals aura-of-life dominate-beast awaken",
        {asi:{wis:2},flex:[1]}),
    dragonmark("making","Метка создания","int",["arc","artisan"],[["mending",1,0],["magic-weapon"]],
        "identify tensers-floating-disk continual-flame magic-weapon conjure-barrage elemental-weapon fabricate stone-shape creation",
        {asi:{int:2},flex:[1],toolChoice:{count:1,group:"artisan"},spells:[spell("mending","int"),spell("magic-weapon","int",1,1,{concentration:false})]}),
    dragonmark("passage","Метка прохода","dex",["acr","land"],[["misty-step"]],
        "expeditious-retreat jump misty-step pass-without-trace blink phantom-steed dimension-door freedom-of-movement teleportation-circle",
        {asi:{dex:2},flex:[1],speed:{walk:35}}),
    dragonmark("sentinel","Метка стража","wis",["ins","prc"],[["shield"]],
        "compelled-duel shield-of-faith warding-bond zone-of-truth counterspell protection-from-energy death-ward guardian-of-faith bigbys-hand",
        {asi:{con:2,wis:1},features:[r("vigilant-guardian","Бдительный страж",{range:5,uses:1,recovery:"lr"})]})
])]}
const ancestral={choices:[flexible(),sizeChoice()],languageChoice:1,skillChoice:skillChoice(2)}
export const lineages={
    82:halfling,83:halfElf,87:tiefling,96:human,97:{...shifter(),languageChoice:1},98:elf,
    99:{asi:{cha:2,int:1},...langs("abyssal","draconic"),...yuan()},
    100:{...ancestral,...sight,type:"fey",features:[f("token","Жуткий сувенир")],
        spells:[originSpell("disguise-self","choose"),originSpell("hex","choose")]},
    101:{...ancestral,features:[poison,f("no-sleep","Бессмертная природа",{effects:[{key:"no-sleep"},{key:"respiration",mode:"none"}]}),r("death-advantage","Стойкость к смерти"),
        r("past-life","Знания из прошлой жизни",{uses:"pb",die:6,recovery:"lr"})]},
    102:{...ancestral,...sight,speed:{walk:35,climb:35},features:[f("nature","Природа нежити",respiration("none")),f("spider","Паучье лазание",{at:3,effects:[{key:"spider-grip"}]}),
        natural("vampire-bite","Укус вампира",4,"piercing",{ability:"con",vampire:true,uses:"pb",recovery:"lr"})]},
    103:{languageChoice:1,flex:[2],choices:[sizeChoice(),freeFeat(),choice("trait","Выборочная особенность",[
        f("darkvision","Тёмное зрение",sight),f("skill","Навык",{skillChoice:skillChoice()})])]}
}
