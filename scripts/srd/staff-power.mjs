import {fixedArmorClass,legacyRollKey,rollBonus} from "../combat/actor-stats.mjs"
import {applicable} from "../combat/foundry-effects.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"

// One copy provides the passive bonus. Power Strike and Cast always refer
// to an individual embedded item, even when two staves have the same name.
export function registerPower(actor,doc,item,rows) {
    const s=actor.srd
    const id=item.id ?? item._id
    if (!id) return
    if (s.powerGear) {
        s.powerGear.ids.push(id)
        return
    }
    const changes=rows(item.effects).filter(e=>e.transfer && applicable(e))
        .flatMap(e=>rows(e.system?.changes ?? e.changes)).filter(c=>c.type==="add")
    const value=key=>Number(changes.find(c=>legacyRollKey(c.key)===key)?.value)||0
    const gear=s.powerGear={ids:[id],active:true,ac:fixedArmorClass(doc.system?.attributes?.ac) ? 0 : value("system.attributes.ac.bonus"),
        save:value("system.bonuses.abilities.save") || value("system.rolls.ability.save.bonus"),
        rsak:value("system.bonuses.rsak.attack"),msak:value("system.bonuses.msak.attack")}
    if (gear.rsak || gear.msak) s.warWands??=[]
    // The aim calculation subtracts transferred effects from a prepared
    // spell roll before adding the bonuses of items still held.
    for (const key of ["rsak","msak"]) {
        const total=rollBonus(doc.system,key,"attack")
        const raw=doc._source?.system ?? doc.system?._source
        if (!gear[key] || !total || total==="0" || raw && rollBonus(raw,key,"attack")===total) continue
        const already=s.wandInAttack??={}
        already[key]=(already[key] || 0)+gear[key]
    }
}

export function syncPower(actor,blocked=actor.srdMobilityBlocked) {
    const gear=actor.srd?.powerGear
    if (!gear) return
    const active=!blocked && gear.ids.some(id=>!actor.srdDropped?.has(id) && !actor.srdDrainedStaves?.has(id))
    if (active===gear.active) return
    gear.active=active
    const delta=active?1:-1
    if (gear.ac) {
        actor.AC+=delta*gear.ac
        actor.srd.itemAC+=delta*gear.ac
    }
    if (gear.save) {
        actor.srd.itemSave+=delta*gear.save
        for (const key of Object.keys(actor.abilityMods)) actor.saveBonuses[key]+=delta*gear.save
    }
}

export function finalPower(ctx,id,pool) {
    const {actor,roller,state,sim}=ctx
    if (actor.pools[pool]!==0 || !actor.srd?.powerGear?.ids.includes(id) || actor.srdDrainedStaves?.has(id)) return
    const roll=roller.die(20)
    if (roll===1) {
        ;(actor.srdDrainedStaves??=new Set()).add(id)
        syncPower(actor,!!antimagicAt(state,actor))
    } else if (roll===20) actor.pools[pool]=roller.die(8)+2
    const result=roll===1 ? "сохранился только бонус оружия" : "осталось зарядов "+actor.pools[pool]
    sim.log(state,actor.name+" — Посох силы, последний заряд, к20 = "+roll+", "+result)
}
