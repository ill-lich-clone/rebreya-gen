import assert from "node:assert/strict"
import {opponent,trial} from "./combat-origin-context.mjs"
import {heal} from "../scripts/srd/core.mjs"

export function woundingSword(doc,items,carrier) {
    for (const [attuned,d20] of [[true,16],[true,1],[false,16]]) {
        const actor=carrier(doc,{attuned})
        const actions=actor.actions.filter(a=>a.sourceId===doc._id && a.executable && !a.disabled)
        assert.deepEqual(actions.map(a=>a.type),["attack"])
        const c=trial(actor)
        const {target,cast,roller}=c
        roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        roller.die=()=>3
        assert.ok(cast(actions[0]))
        const wounded=attuned && d20!==1
        const loss=d20===1?0:doc.system.damage.base.number*3+2
        assert.equal(target.maxHP-target.currentHP,loss)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionSlotsRemaining,0)
        for (const con of [14,15,14]) {
            roller.d20=()=>con
            c.event({...c,actor:target},"start")
        }
        assert.equal(target.maxHP-target.currentHP,loss+(wounded?6:0))
        target.currentHP-=5
        heal(c,target,100)
        assert.equal(target.maxHP-target.currentHP,wounded?loss+6:0)
    }
    return "damage"
}

export function strikeMace(doc,items,carrier) {
    const smite=doc.system.identifier==="mace-of-smiting"
    const cases=smite ? [["humanoid",10,50,0],["construct",10,50,8],["construct",20,49,23],
        ["construct",20,48,23,true],["humanoid",20,39,15]] :
        [["humanoid",11,30,5],["fiend",11,37,11],["undead",11,36,11,true],["fiend",11,36,11,false,true]]
    for (const [type,d20,hp,damage,killed=false,afraid=false] of cases) {
        const actor=carrier(doc)
        const actions=actor.actions.filter(a=>a.sourceId===doc._id && a.executable && !a.disabled)
        assert.deepEqual(actions.map(a=>a.type),["attack"])
        const {target,cast,roller}=trial(actor)
        target.creatureType=type
        target.currentHP=hp
        target.AC=smite?18:16
        roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        roller.d20=()=>afraid?15:14
        roller.die=()=>3
        assert.ok(cast(actions[0]))
        assert.equal(actor.damageDealt,damage)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.kills,Number(killed))
        assert.equal(target.dead,killed)
        assert.equal(target.conditions.some(c=>c.id==="frightened"),afraid)
    }
    return "damage"
}

export function chargedStaff(doc,items,carrier) {
    const power=doc.system.identifier==="staff-of-power",pool="uses:"+doc._id
    for (const [d20,last] of [[1,1],[15,1],[15,20],[15,15]]) {
        const actor=carrier(doc,{uses:{...doc.system.uses,spent:Number(doc.system.uses.max)-1}},null,null,power?"wizard":"druid")
        const actions=actor.actions.filter(a=>a.sourceId===doc._id && a.executable && !a.disabled && !a.srd?.device)
        assert.deepEqual(actions.map(a=>a.type),["attack"])
        const c=trial(actor)
        const {target,cast,roller}=c
        let exhausted=0
        roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        roller.d20=()=>last
        roller.die=sides=>{
            if (sides!==20) return 3
            exhausted++
            return last
        }
        assert.ok(cast(actions[0]))
        const hit=d20!==1
        assert.equal(target.maxHP-target.currentHP,hit?(power?10:11):0)
        assert.equal(actor.resourcesUsed,Number(hit))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(exhausted,Number(power && hit))
        assert.equal(actor.pools[pool],hit?(power && last===20?5:0):1)
        if (power) {
            assert.equal(actor.AC,hit && last===1?12:14)
            assert.equal(actor.saveBonuses.con,hit && last===1?2:4)
        } else {
            const mode={}
            c.event({...c,actor:target},"saveMode",{mode,ability:"con"})
            assert.equal(!!mode.disadvantage,hit && last<15)
        }
    }
    return "damage"
}

export function markedWeapon(doc,items,carrier) {
    const bow=doc.system.identifier==="oathbow",pool="uses:"+doc._id
    const arrow=bow && items.find(i=>i.system.identifier==="arrow")
    const ammo=arrow && {id:arrow._id,name:arrow.name,type:arrow.type,system:{...arrow.system,quantity:2}}
    for (const allowed of [true,false]) {
        const actor=carrier(doc,{},ammo)
        const c=trial(actor)
        const {target,cast,sim,state,roller,roundStats}=c
        const attack=actor.actions.find(a=>a.type==="attack" && a.sourceId===doc._id && a.tags.includes(bow?"ranged":"melee"))
        assert.ok(attack && !attack.costs.length)
        assert.ok(actor.actions.every(a=>a.sourceId!==doc._id || a.type==="attack" || a.srd?.key==="coat-venom"))
        if (bow) {
            actor.srdSilenced=!allowed
            target.position.x=7
        } else {
            const coat=actor.actions.find(a=>a.srd?.key==="coat-venom")
            assert.ok(coat && cast(coat))
            assert.equal(actor.actionSlotsRemaining,0)
            assert.equal(actor.pools[pool],0)
        }
        let roll=1
        roller.d20Result=()=>({value:roll,rolls:[roll],mode:"normal"})
        roller.d20=()=>allowed?14:15
        roller.die=()=>3
        const strike=()=>sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats,attack.attacks[0])
        strike()
        assert.equal(actor.pools[pool],Number(bow && !allowed))
        assert.equal(target.currentHP,150)
        roll=14
        strike()
        assert.equal(150-target.currentHP,bow?(allowed?14:5):(allowed?12:6))
        if (bow) assert.equal(actor.pools["quantity:"+arrow._id],0)
        else {
            assert.equal(target.conditions.some(e=>e.id==="poisoned"),allowed)
            const hp=target.currentHP
            strike()
            assert.equal(hp-target.currentHP,6)
        }
        assert.equal(actor.resourcesUsed,bow?2+Number(allowed):1)
    }
    return "damage"
}

export function specialWeapon(doc,items,carrier) {
    const key=doc.system.identifier
    const hammer=key==="hammer-of-thunderbolts",mace=key==="mace-of-terror"
    const pool="uses:"+doc._id
    const gear=hammer && items.filter(i=>["3TWT5bv3z5zGUZCe","ER75WHewYN04Zp11"].includes(i._id)).map(i=>({
        ...i,id:i._id,_stats:{compendiumSource:"Compendium.dnd5e.items.Item."+i._id},
        system:{...i.system,quantity:1,equipped:true,attuned:true,identified:true}
    }))
    for (const ready of [true,false]) {
        const actor=carrier(doc,ready?{}:{uses:{...doc.system.uses,spent:Number(doc.system.uses.max)}},gear)
        const c=trial(actor)
        const {target,cast,sim,state,roller}=c
        const actions=actor.actions.filter(a=>a.sourceId===doc._id)
        const melee=actions.find(a=>a.type==="attack" && a.tags.includes("melee"))
        assert.ok(melee && !melee.costs.length && melee.range===5)
        assert.ok(actions.every(a=>a.type==="attack" || a.srd?.key==="mace-of-terror"))
        const power=actions.find(a=>a.srd?.specialThrow || a.srd?.key===key)
        assert.ok(power)
        assert.equal(sim.isActionAvailable(power,state.options,actor),ready)
        roller.d20Result=()=>({value:14,rolls:[14],mode:"normal"})
        roller.die=()=>3
        roller.d20=()=>8
        assert.ok(cast(ready?power:melee))
        const damage=ready ? (hammer?14:mace?0:17) : (hammer?14:5)
        assert.equal(150-target.currentHP,damage)
        assert.equal(actor.pools[pool],ready?Number(doc.system.uses.max)-1:0)
        assert.equal(actor.resourcesUsed,ready?(mace?1:2):0)
        if (mace || hammer) assert.equal(target.conditions.some(t=>t.id===(mace?"frightened":"stunned")),ready)
        if (!mace && ready) assert.ok(actor.srdDropped.has(doc._id))
    }
    return mace || hammer ? "condition" : "damage"
}

export function cursedEdge(doc,items,carrier) {
    const axe=doc.system.identifier.startsWith("berserker-")
    for (const attuned of [true,false]) {
        const actor=carrier(doc,{attuned})
        const c=trial(actor)
        const {target,cast,sim,state,roller,roundStats}=c
        const actions=actor.actions.filter(a=>a.sourceId===doc._id)
        assert.ok(actions.length && actions.every(a=>a.type==="attack"))
        const attack=actions.find(a=>a.tags.includes("melee") && a.actionSlot==="action")
        assert.ok(attack && !attack.costs.length)
        const roll=axe?14:20
        roller.d20Result=()=>({value:roll,rolls:[roll],mode:"normal"})
        roller.die=()=>3
        if (axe) {
            assert.equal(actor.maxHP,attuned?105:100)
            assert.equal(actor.currentHP,100)
            roller.d20=()=>13
            c.hit(1)
            assert.ok(!actor.srdBerserk)
            roller.d20=()=>12
            c.hit(1)
            assert.equal(!!actor.srdBerserk,attuned)
            const ally=opponent("friend",2,3)
            ally.team="party"
            ally.engaged=true
            state.combatants.push(ally)
            target.position.x=5
            if (attuned) {
                assert.ok(sim.runTurn(state,actor,roller,roundStats))
                assert.equal(ally.currentHP,144)
                assert.equal(target.currentHP,150)
            }
        } else {
            target.legendaryActionsMax=1
            target.resistances=["slashing"]
            const base=doc.system.damage.base.number*6+2
            assert.ok(cast(attack))
            assert.equal(150-target.currentHP,attuned ? base+3+18 : Math.floor(base/2))
        }
        assert.equal(actor.resourcesUsed,0)
    }
    return "damage"
}
