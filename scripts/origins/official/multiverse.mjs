import {feature as f,rule as r,choice,variant,flexible,sizeChoice,spell,skillChoice} from "../fields.mjs"
import {respiration,sight,dark,fly,poison,brute,amphibious,claws,aasimar,gith,bugbear,goblin,goliath,hare,wizardCantrip} from "./shared.mjs"
import {originSpell,swim,resilience,centaur,minotaur,lizard,tortle,triton,firbolg,fairy,tabaxi,satyr,
    yuan,changeling,elfBase,raven,eladrin,shifter} from "./peoples.mjs"

const m=(fields,selectSize=false)=>({languageChoice:1,...fields,
    choices:[flexible(),...(selectSize?[sizeChoice()]:[]),...(fields.choices??[])]})
const elf=extra=>({...elfBase,...extra,features:[...elfBase.features,...(extra.features??[])]})
const innate=(id,at,opts)=>originSpell(id,"choose",at,opts)
const air=f("air","Дженази воздуха",{speed:{walk:35},resist:["lightning"],features:[f("breath","Бесконечное дыхание",respiration("endless"))],
    spells:[spell("shocking-grasp","choose"),innate("feather-fall",3),innate("levitate",5)]})
const koboldSpells=wizardCantrip()
koboldSpells.name="Заговор чародея"
for(const o of koboldSpells.options)o.spells[0].ability="choose"
const celestial=aasimar(true)
const gift={uses:"pb",recovery:"lr"}
export const multiverse={
    104:m({features:[fly(),claws()],spells:[innate("gust-of-wind",3)]}),
    105:{...celestial,languageChoice:1,choices:[sizeChoice(),...celestial.choices]},
    106:m({...sight,features:bugbear(true)}),
    107:m(gith(true,true)),108:m(gith(false,true)),
    109:m({...dark,size:"sm",spells:[innate("disguise-self",3,{self:true}),innate("nondetection",5,{self:true})],
        features:[r("gnome-cunning","Гномье магическое сопротивление",{spellsOnly:true}),
            r("skill-advantage","Камуфляж свирфнеблина",{skills:["ste"],...gift})]}),
    110:m({...sight,size:"sm",features:goblin(true)}),
    111:m(goliath(true)),
    112:m({...sight,choices:[variant([air,
        f("earth","Дженази земли",{features:[r("earth-walk","Хождение по земле")],
            spells:[spell("blade-ward","choose"),innate("pass-without-trace",5)],effects:[{key:"quick-ward",...gift}]}),
        f("fire","Дженази огня",{resist:["fire"],spells:[spell("produce-flame","choose"),innate("burning-hands",3),innate("flame-blade",5)]}),
        f("water","Дженази воды",{...swim,resist:["acid"],features:[amphibious],spells:[
            spell("acid-splash","choose"),innate("create-or-destroy-water",3),innate("water-walk",5)]})])]},true),
    113:m({...dark,features:[poison,r("mental-discipline","Псионическая стойкость",{conditions:["charmed","stunned"]})],
        spells:[innate("enlarge-reduce",3,{mode:"enlarge",self:true}),innate("invisibility",5,{self:true})]}),
    114:m(hare,true),
    115:m({size:"sm",skillChoice:skillChoice(2),features:[f("forgery","Экспертная подделка"),f("mimicry","Имитирование"),
        r("skill-advantage","Воспоминания кенку",{proficient:true,...gift})]}),
    116:m(centaur(true)),
    117:m({size:"sm",...sight,features:[r("draconic-cry","Рёв дракона",{range:10,...gift})],choices:[
        choice("legacy","Наследие кобольдов",[
            f("craft","Хитрость",{skillChoice:skillChoice(1,["arc","inv","med","slt","sur"])}),
            r("brave","Неповиновение"),f("magic","Драконье чародейство",{choices:[koboldSpells]})])]}),
    118:m({...lizard(true),skillChoice:skillChoice(2,["ani","med","nat","prc","ste","sur"])}),
    119:m(minotaur(true)),
    120:m(elf({...swim,resist:["cold"],features:[amphibious,f("sea","Друг морей")]})),
    121:m({...sight,features:[brute,resilience,r("adrenaline","Выброс адреналина",gift)]}),
    122:m(satyr(true)),123:m(tabaxi(true),true),124:m(tortle(true),true),
    125:m(triton(true)),126:m(firbolg(true)),127:m(fairy),
    128:m({...sight,features:[r("mental-discipline","Наследие фей",{conditions:["charmed"]}),
        r("fey-gift","Дар фей",gift),r("saving-face","Численное преимущество",{cap:3,...gift})]}),
    129:m(changeling(true),true),130:m(elf(raven(true))),131:m(shifter(true)),
    132:m(elf(eladrin(true))),133:m(yuan(true),true)
}
