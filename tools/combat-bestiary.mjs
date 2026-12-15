import {srdSources} from "../scripts/srd/sources.mjs"
import {describeSrdItem} from "../scripts/srd/rules.mjs"
import {project} from "./compile-summons.mjs"
import {actionsBySource,monsterActionCard} from "../scripts/combat/monster-coverage.mjs"

const status=new Map(srdSources.filter(s=>s.type==="spell").map(s=>[s.key,describeSrdItem(s).status]))
function spellType(key) {
    const kind=status.get(key)
    return kind==="noncombat" ? "outside" : kind==="excluded" ? "excluded" : "spell"
}

function spellSlot(item,activities,choices) {
    const matches=timing=>timing?.type==="minute" ?
        choices.some(c=>c.actionSlot==="action" && c.srd?.castTurns===10*Number(timing.value)) :
        choices.some(c=>c.actionSlot===timing?.type)
    const base=item.system.activation
    if (!activities.length) return matches(base)
    return activities.some(a=>!a.disabled && matches(a.activation?.override || !base?.type ? a.activation : base))
}

export function cards(doc,npc) {
    const byId=actionsBySource(npc)
    const rows=[]
    for (const item of doc.items) {
        const activities=Object.values(item.system.activities??{})
        if (item.type==="spell") {
            const id=item._id,key=item.system.identifier || item.name
            const choices=byId.get(id)
            rows.push({id,key,type:spellType(key),mapped:!!choices && spellSlot(item,activities,choices)})
            continue
        }
        const card=monsterActionCard(doc._id,item,activities,byId,npc.srd?.monster)
        if (card) rows.push(card)
    }
    return rows.sort((a,b)=>a.id.localeCompare(b.id,"en"))
}

export function exerciseBestiary(monsters,summons=[],adapt=project) {
    // An exact round trip through the summon catalog has already compared
    // the executable actions and trait flags against the raw projection.
    const ready=new Map(summons.filter(r=>r.matched===true && r.sourceIntact===true &&
        r.issues?.length===0 && Array.isArray(r.cards)).map(r=>[r.uuid,r]))
    return monsters.map(doc=>{
        const uuid="Compendium.dnd5e.monsters.Actor."+doc._id
        const row={uuid,key:doc.system.identifier || doc.name,name:doc.name,issues:[],cards:[]}
        try {
            const reuse=ready.get(uuid)
            row.cards=reuse?.key===row.key ? reuse.cards : cards(doc,adapt(doc))
        } catch (e) { row.issues.push(e.message) }
        return row
    })
}
