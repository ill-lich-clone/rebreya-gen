import {feature as f,rule as r,choice,spell,natural,skillChoice} from "./fields.mjs"
import {wizardCantrip} from "./official/shared.mjs"

const pair=(amount,...abilities)=>({amount,abilities})
const option=(key,fields={})=>({effects:[{key,...fields}]})
const legendary=(classes,asi,flex,more)=>({mythic:true,classes:classes.split(" "),asi,flex,...more})
const once={uses:1,recovery:"lr"}
const effectChoice=(name,opts)=>({...choice(name,"Аспект · "+name,opts),aspect:true})
const aspects=[
    effectChoice("Крылья",[f("none","Нет"),r("flight","Крылья демона",{speed:25,except:[]},{id:"demon"}),
        r("flight","Крылья небожителя",{speed:35,except:["medium","heavy"]},{id:"divine"})]),
    effectChoice("Сопротивление",[f("neutral","Некротический урон",{resist:["necrotic"]}),f("fire","Огонь",{resist:["fire"]}),f("light","Излучение",{resist:["radiant"]})]),
    effectChoice("Глаза",[f("none","Обычное зрение"),f("demon","Тёмное зрение",{senses:{darkvision:30}}),
        r("true-sight","Божественные глаза",{pool:"nephilim-sight",range:10,uses:1,recovery:"10m"})]),
    effectChoice("Тело",[f("none","Человеческое тело"),r("ability-check","Харизма",{ability:"cha",bonus:1},{id:"cha"}),
        r("ability-check","Мудрость",{ability:"wis",bonus:1},{id:"wis"})]),
    effectChoice("Руки",[f("skill","Умелые руки",{skillChoice:skillChoice()}),natural("claws","Когти демона",6,"slashing"),
        r("healing-hands","Божественное касание",{amount:"pb",...once})]),
    effectChoice("Язык",[r("flat-skill","История",{skills:["his"],bonus:2}),f("fiend","Инфернальный",{languages:["infernal"]}),
        f("divine","Небесный",{languages:["celestial"]})])
]
// The empowered columns replace the ordinary columns. IDs remain stable across a rebuild.
const enhanced=[
    [{speed:{climb:30,swim:30}},option("flight",{speed:30,except:[]}),option("flight",{speed:40,except:["heavy"]})],
    [{resist:["necrotic","lightning"]},{resist:["fire","acid"]},{resist:["radiant","force"]}],
    [{senses:{blindsight:10}},{senses:{darkvision:60}},option("true-sight",{pool:"nephilim-sight",range:30,uses:1,recovery:"10m"})],
    [option("untrained-check",{bonus:1}),option("ability-check",{ability:"cha",bonus:2}),option("ability-check",{ability:"wis",bonus:2})],
    [{skillChoice:skillChoice(2)},option("natural-attack",{die:4,dice:2,type:"slashing"}),option("healing-hands",{amount:"level",...once})],
    [option("flat-skill",{skills:["his"],bonus:3}),{languages:["infernal","abyssal"]},{languages:["celestial","infernal"]}]
]
const titles=[["Приспособленец","Крылья демона","Крылья небожителя"],["Некротическая энергия и электричество",
    "Огонь и кислота","Излучение и силовое поле"],["Человеческий глаз","Глаза демона","Божественные глаза"]]
for(const [i,c] of aspects.entries())c.enhanced=c.options.map((o,n)=>f(o.id,titles[i]?.[n]??o.name,enhanced[i][n]))

const magic=wizardCantrip()
magic.options.push(f("sacred-flame","Священное пламя",{spells:[spell("sacred-flame","choose")]}))
for(const o of magic.options)o.spells[0].ability="choose"
const giantTribe=choice("tribe","Великанье племя",[
    r("skill-advantage","Холмовой великан",{skills:["sur"]}),f("stone","Каменный великан",{restHours:4}),
    f("frost","Ледяной великан",{resist:["cold"]}),f("fire","Огненный великан",{tools:["smith"]}),
    r("flat-skill","Облачный великан",{skills:["dec","per"],bonus:2}),
    r("contact-damage","Штормовой великан",{damage:"lightning",formula:"1d4"})
])

// These are available to existing actors. An explicit GM choice is required for a new trial.
export const mythicOrigins={
    "минотавры":g=>legendary("barbarian fighter druid warlock paladin sorcerer",{con:2,int:-1},[pair(2,"str","wis","cha")],{
        senses:{darkvision:60},features:[g(1),g(2,option("natural-attack",{die:6,type:"piercing"})),
            r("demon-form","Демоническая форма",{...once},{at:3})],choices:[
            choice("gift","Способность",[g(3,option("goring-rush")),g(4,{spellAbilities:["wis","cha"],choices:[magic]})]),
            choice("higher","Вторая способность",[g(5,option("hammering-horns",{distance:10})),
                g(6,{spellAbilities:["wis","cha"],spells:[spell("cause-fear","choose",1,1),spell("enhance-ability","choose",5,1,{self:true})]})])]}),
    "кентавры":g=>legendary("fighter druid cleric paladin ranger sorcerer",{wis:2},[pair(2,"str","dex"),pair(-2,"int","cha")],{
        languages:["orc","centaur"],languageChoice:0,features:[g(1),g(2),natural("hooves","Копыта",6,"bludgeoning"),
            ...["attack","ac","save","damage"].map((mode,i)=>g(i+3,{at:3,...option("war-song",{mode,pool:"war-song",uses:"pb",recovery:"lr"})}))],
        choices:[choice("nature","Близость с природой",[f("both","Уход за животными и Природа",{skills:["ani","nat"]}),
            f("survival","Выживание с компетентностью",{skills:["sur"],expertise:["sur"]})])]}),
    "леониды":g=>legendary("bard barbarian fighter wizard druid monk paladin ranger sorcerer",{},
        [pair(2,"dex","str"),pair(2,"cha","int"),pair(-1,"wis","con")],{
            skillChoice:skillChoice(1,["ath","prc","sur","itm"]),features:[g(1),natural("claws","Когти",6,"slashing"),
                r("daunting-roar","Рёв",{range:"5pb",ability:"12pb",reb:true,uses:"pb",recovery:"lr"})]}),
    "полувеликаны":g=>legendary("barbarian fighter cleric warlock monk paladin ranger sorcerer",{str:2,dex:-2},[pair(2,"con","wis")],{
        size:"lg",languages:["common","halfgiant"],languageChoice:0,features:[g(1),g(2,{caps:{str:22}}),g(3,{choices:[giantTribe]})]}),
    "нефилимы":g=>legendary("bard fighter wizard cleric artificer warlock monk paladin rogue sorcerer",{},
        [pair(2,"int","cha"),pair(1,"dex","str"),pair(-2,"con","wis")],{racialFeats:[2702],features:[g(1,{choices:aspects})]}),
    "пепельные":g=>legendary("bard fighter wizard druid cleric warlock monk rogue sorcerer",{cha:1},[pair(2,"wis","dex"),pair(-2,"con","str")],{
        features:[g(1),g(2,option("water-fear")),...["ash-shield","ash-blind","ash-sense"].map((key,i)=>
            g(i+3,option(key,{uses:"2pb",pool:"ash",recovery:"lr"})))]}),
    "големы":g=>legendary("barbarian fighter warlock sorcerer druid",{con:2,int:-1},[pair(2,"str","wis","cha")],{
        speed:{walk:25},features:[g(1),g(2,{resist:["psychic","poison"],conditions:["petrified"],...option("immutable")})],
        choices:[choice("vision","Зрение",[g(4,{senses:{darkvision:60}}),g(3,{senses:{blindsight:30},...option("blind-beyond",{distance:30})})]),
            choice("skin","Защита",[g(5,option("magic-resistance",{spellsOnly:true})),
                g(6,option("absorb",{damage:["piercing","slashing"],amount:"pb",ranged:true}))]),
            choice("terrain","Местность при превращении",["lava","ice","desert","forest","mountain","swamp","gm"]
                .map((mode,i)=>g(i+7,{...option("stone-form",{mode,...once}),...(mode==="gm"?{note:"Местность определяет мастер"}:{})})),3)]})
}
