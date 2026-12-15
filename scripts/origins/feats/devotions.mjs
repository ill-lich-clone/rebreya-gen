import {alternatives,effect} from "./helpers.mjs"

const rows=[
    ["devotion","Преданность","protection-from-evil-and-good","sanctuary","lesser-restoration","see-invisibility"],
    ["vengeance","Месть","hunters-mark","bane","hold-person","misty-step"],
    ["heroism","Подвиг","heroism","guiding-bolt","enhance-ability","aid"],
    ["breaker","Клятвопреступник","hellish-rebuke","inflict-wounds","darkness","misty-step"],
    ["nir","Нир’Каду","hunters-mark","disguise-self","pass-without-trace","darkness"],
    ["arcana","Аркана","absorb-elements","detect-magic","enhance-ability","mirror-image"],
    ["law","Магистрат","command","comprehend-languages","zone-of-truth","detect-thoughts"]
]
const terms=[
    ["Защита от зла и добра","Убежище"],["Метка охотника","Порча"],["Героизм","Направляющий снаряд"],
    ["Адское возмездие","Нанесение ран"],["Метка охотника","Маскировка"],
    ["Поглощение стихий","Обнаружение магии"],["Приказ","Понимание языков"]
]
export const oaths=alternatives("oathName","Клятва паладина",rows.map(([name,label],i)=>[name,label,{
    ...effect("oath",{name}),...alternatives("terms","Догматы 3-го уровня",[
        ["first",terms[i][0]],["second",terms[i][1]],["both","Оба догмата"]
    ])
}]))
const life=["bless","cure-wounds","lesser-restoration","spiritual-weapon","beacon-of-hope","revivify",
    "death-ward","guardian-of-faith","mass-cure-wounds","raise-dead"]
const cleric=f=>f.parts[0].group==="cleric"
const grants=(ids,ability)=>ids.map(id=>({id,ability,slots:true}))

export function faithSpells(ctx,entry,spells,questions){
    const {feats,spellcasting}=ctx.state
    const ix=entry.ix
    if(ix===2093){
        const index=feats.indexOf(entry)
        for(let i=index+1;i<feats.length;i++)if(cleric(feats[i]) && ["major","general"].includes(feats[i].parts[0].tier))
            questions.push(questions[0])
        return
    }
    if(!spellcasting && ctx.classId!=="warlock")return
    if(ix===2087)spells.push(...grants(life.slice(0,2*feats.filter(cleric).length),"wis"))
    if(ix!==2240 && ix!==2254)return
    const choices=feats.find(f=>f.ix===2240)?.decisions
    const list=rows.find(([name])=>name===choices?.oathName)
    if(!list)return
    const {terms}=choices
    const ids=ix===2254?list.slice(4):terms==="both"?list.slice(2,4):[list[terms==="second"?3:2]]
    spells.push(...grants(ids,"cha"))
}
