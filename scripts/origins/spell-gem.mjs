import {proficiency} from "./selection.mjs"

const traditions={wizard:["Волшебник","int"],bard:["Бард","cha"],cleric:["Жрец","wis"],druid:["Друид","wis"],
    paladin:["Паладин","cha"],ranger:["Следопыт","wis"],warlock:["Колдун","cha"],sorcerer:["Чародей","cha"]}
const options=Object.entries(traditions).map(([id,[label]])=>({id,label}))
const valid=({system:s})=>s.level<=5 && ["action","minute","hour"].includes(s.activation?.type)

export function engraved(ctx,entry,grants){
    const {catalog,pick,level,classId}=ctx
    const limit=Math.ceil(proficiency(level)/2)
    const count=Number(pick(entry.key+"-gems","Самоцветы с готовыми заклинаниями",
        Array.from({length:limit+1},(_,i)=>({id:String(i),label:i?String(i):"Нет"}))))
    const caster=!["ranger","paladin"].includes(classId) || level>1?traditions[classId]?.[1]:undefined
    for(let n=1;n<=count;n++){
        const prefix=entry.key+"-gem-"+n
        const title="Самоцвет "+n
        const cls=pick(prefix+"-class",title+" · список заклинаний",options)
        const list=(catalog.lists.get(cls)??[]).filter(valid)
        const id=pick(prefix+"-spell",title+" · заклинание",list.map(i=>({
            id:i.system.identifier,label:(i.system.level||"Заговор")+" · "+i.name
        })))
        grants.push({id,ability:caster??traditions[cls][1],uses:1,gem:n,componentless:true})
    }
}

export function loadGem(item,n){
    const s=item.system
    item.name="Самоцвет "+n+" · "+item.name
    s.uses.recovery=[]
    s.activation={type:"action",value:1}
    for(const a of Object.values(s.activities)){
        if(a.activation?.override && !["action","minute","hour"].includes(a.activation.type))continue
        a.activation={override:true,type:"action",value:1}
        a.consumption={...a.consumption,spellSlot:false,targets:[{type:"itemUses",target:"",value:"1"}]}
    }
}

export function gemStats(hero,action,ability,level){
    const max=Math.max(0,...Object.keys(hero.spellSlots??{}).filter(k=>hero.spellSlots[k]?.max>0).map(Number))
    const spellDC=[13,13,13,15,15,17][level]
    const attack=[5,5,5,7,9,9][level]
    return {gem:{ability,check:level>max?10+level:0},
        saveDC:Math.max(action.saveDC,spellDC),attackBonus:Math.max(action.attackBonus,attack)}
}

export function validGem(hero,action){
    const {gem}=action.srd
    const key="uses:"+action.sourceId
    const level=action.spellLevel
    return !!hero.srd?.origins?.rules?.["gem-spell"] && !action.consumesSpellSlot && Number.isInteger(level) &&
        level>=0 && level<=5 && ["int","wis","cha"].includes(gem?.ability) &&
        gem.check===gemStats(hero,action,gem.ability,level).gem.check && Array.isArray(action.costs) &&
        action.costs.some(c=>c.key===key && c.cost===1) && [0,1].includes(hero.pools?.[key])
}
