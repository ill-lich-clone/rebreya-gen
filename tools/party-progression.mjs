// Test-only counterfactuals. Always start from a complete, exported v2 preset.
const automatic=new Map([
    ["sneak-attack","rogue"], ["colossus-slayer","ranger"], ["divine-strike","cleric"],
    ["action-surge","fighter"]
])

export function makeVariant(source,iq,without=null){
    const ids=source.combatants?.map(a=>a.id)??[]
    if(source.version!==2 || !source.scene || !source.options?.seed ||
        source.options.enemyTacticalIntelligence!==5 || new Set(ids).size!==ids.length ||
        source.combatants.filter(a=>a.hero && a.team==="party" && a.start).length!==5 ||
        !Number.isInteger(iq) || iq<0 || iq>10)throw new Error("Invalid progression comparison")
    const copy=structuredClone(source)
    copy.options.partyTacticalIntelligence=iq
    if(without===null)return copy
    const {id,key}=without
    const actor=copy.combatants.find(a=>a.id===id && a.hero && a.team==="party" && a.start)
    const match=a=>a.srd?.key===key || a.srd?.origin===key
    const actions=actor?.actions.filter(match)??[]
    if(!key || actor?.srd?.features?.[key]!==true ||
        (!actions.length && automatic.get(key)!==id))
        throw new Error("Unavailable or unsupported omission "+id+"/"+key)
    const sources=new Set(actions.map(a=>a.sourceId).filter(Boolean))
    if(actor.actions.some(a=>sources.has(a.sourceId) && !match(a)))
        throw Error("Shared source would remove another action")
    const names=new Set()
    for(const row of actor.srd.coverage??[])if(row.key===key){
        row.available=false
        names.add(row.name)
    }
    delete actor.srd.features[key]
    delete actor.srd.poolKeys[key]
    const keep=a=>!match(a) && !sources.has(a.sourceId)
    actor.actions=actor.actions.filter(keep)
    // The UI cache can contain a pre-conversion activity without an SRD key.
    for(const [group,rows] of Object.entries(actor.abilityGroups)){
        actor.abilityGroups[group]=rows.filter(a=>keep(a) && !names.has(a.name))
    }
    return copy
}
