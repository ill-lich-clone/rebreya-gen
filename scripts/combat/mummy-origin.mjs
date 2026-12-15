import {monsterOrigin} from "./monster-origin.mjs"

const mummy="t8WYD7ak07X7xpx8", lord="UFW8M3JHzHkxUEGM"
const native=new Map([
    [mummy,{fist:"ik1IkSZi4fpiGbB3",glare:"8Jju4CVZaIDab6Ju",multi:"uGJpXeUbei6zXTd1",utility:"ZBSXB6xP0yfW3T1D",rot:12,wis:11}],
    [lord,{fist:"5VmCO7pd2vpSCpq2",glare:"GSbdcVdjyBwAmgk9",multi:"xZSeAPj02NKne0AK",utility:"scL8qDJ88TOfGkSZ",rot:16,wis:16}]
])
const ref=i=>i._stats?.compendiumSource || i.flags?.core?.sourceId || i.sourceId
const id=i=>i.id ?? i._id
const embedded=key=>"Compendium.dnd5e.monsters.Actor."+mummy+".Item."+native.get(mummy)[key]
function fixedSave(a,ability,dc) {
    const save=a.save,abilities=save?.ability
    return !a.damage?.parts?.length && !save?.bonus && !save?.dc?.calculation && +save?.dc?.formula===dc &&
        (save.dc.value==null || +save.dc.value===dc) && (abilities?.size ?? abilities?.length)===1 &&
        (abilities.has?.(ability) ?? abilities.includes?.(ability))===true
}
const basic=a=>!a.disabled && +a.activation?.value===1 && !a.uses?.max && !a.consumption?.targets?.length

export function hasMummyRot(actor,item,a,activities,statuses) {
    const origin=monsterOrigin(actor),s=item.system,row=native.get(origin)
    if (!row || actor.system?.source?.rules!=="2014" || s.type?.value!=="natural" ||
        id(item)!==row.fist || s.uses?.max || activities.length!==2 || statuses.size!==1 || !statuses.has("cursed")) return false
    if (origin===mummy ? ref(item) : ref(item)!==embedded("fist")) return false
    const attack=activities.find(t=>t.type==="attack")
    return !!attack && id(attack)==="jv3Uz0EcvkblTQiY" && attack.activation?.type==="action" &&
        activities.every(basic) && id(a)==="aKkGG9wpEFZSfhFO" && a.activation?.type==="special" && fixedSave(a,"con",row.rot)
}

function standard(actor,item,activities,slot) {
    const a=activities[0],s=item.system
    if (actor.system?.source?.rules!=="2014" || s?.source?.rules!=="2014" || s.type?.value!=="monster" ||
        item.type!=="feat" || s.uses?.max || activities.length!==1 || !basic(a) ||
        a.activation.type!==slot || a.activation.condition) return
    return native.get(monsterOrigin(actor))
}

export function glarePower(actor,item,activities) {
    const row=standard(actor,item,activities,"action"),a=activities[0]
    if (!row || id(item)!==row.glare || a.type!=="save" || id(a)!=="vBP1Ivo8gjkv4DVp" || !fixedSave(a,"wis",row.wis)) return
    const higher=row===native.get(lord)
    if (higher ? ref(item)!==embedded("glare") : !/^Compendium\.dnd5e\.monsterfeatures\.(?:Item\.)?H306eluIH47Wfr0U$/.test(ref(item))) return
    const p=item.system.properties
    if (!(p?.has?.("mgc") || p?.includes?.("mgc")) || +a.range?.value!==60 || a.range?.units!=="ft" ||
        +a.duration?.value!==1 || a.duration?.units!=="turn" || a.duration.concentration ||
        a.target?.affects?.type!=="creature" || +a.target.affects.count!==1) return
    const ids=new Set(Array.from(a.effects ?? [],e=>!e.onSave && id(e)))
    if (ids.size!==2 || !ids.has("ebQZNdQTJtOhr7Lq") || !ids.has("HaYWb6flfwYF7zHi")) return
    return {activity:a,key:"dreadful-glare",specific:{magical:true,lord:higher,glareFor:row.multi}}
}

// A single embedded attack on these two sheets also links a gaze. The
// legendary item offers a choice, whereas Multiattack includes both.
export function mummySequence(actor,item,activities,index,legendary=false) {
    if (legendary && id(item)!=="MVq9wNMasHT5Cr1J") return
    if (!legendary && id(item)!==native.get(mummy).multi && id(item)!==native.get(lord).multi) return
    const row=standard(actor,item,activities,legendary?"legendary":"action"),a=activities[0]
    if (!row || a.type!=="utility") return
    if (legendary) {
        if (row!==native.get(lord) || item.system.identifier!=="attack" || id(a)!=="RDdWD0VWUqslOXJm" || ref(item)) return
    } else if (item.system.identifier!=="multiattack" || id(item)!==row.multi || id(a)!==row.utility ||
        !/^Compendium\.dnd5e\.monsterfeatures\.(?:Item\.)?EqoLg8T8EHvhJgKE$/.test(ref(item))) return
    const find=(id,test)=>index.get(id)?.find(t=>t.sourceId===id && !t.disabled && t.actionSlot==="action" && t.executable && test(t))
    const fist=find(row.fist,t=>t.type==="attack" && t.hitSave?.mummyRot)
    const gaze=find(row.glare,t=>t.srd?.key==="dreadful-glare" && t.srd.glareFor===row.multi)
    if (fist && gaze) return {fist,gaze}
}
