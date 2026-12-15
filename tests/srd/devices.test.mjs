import assert from "node:assert/strict"
import { EncounterSimulator, CombatantModel, CombatActionModel, SimulationState, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { srdTargets, srdActionScore, srdEvent } from "../../scripts/srd/effects.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { zoneTrigger } from "../../scripts/srd/actions.mjs"
import { check, packs, item, owner, devices, trial, monster } from "./device-fixture.mjs"

check("a cleric's own Bless costs an action and a spell slot, only the prayer bead uses a bonus action",()=>{
    const necklace=item("necklace-of-prayer-beads")
    necklace.system.activities.JEZSgGmMUnJjLZnY.uses.max="1"
    const spell=item("bless","spells")
    const actor=owner([necklace,spell],"cleric")
    const actions=actor.actions.filter(a=>a.effect?.kind==="bless")
    assert.equal(actions.length,2)
    const ordinary=actions.find(a=>a.sourceId===spell.id)
    const bead=actions.find(a=>a.sourceId===necklace.id)
    assert.equal(ordinary.actionSlot,"action")
    assert.ok(ordinary.consumesSpellSlot)
    assert.equal(bead.actionSlot,"bonus")
    assert.equal(bead.consumesSpellSlot,false)
    const {sim,state,roller,roundStats}=trial(actor,monster("foe","humanoid"))
    actor.spellSlots={1:{value:1,max:1}}
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={}
    assert.equal(sim.resolveTurnAction(state,actor,ordinary,roller,roundStats),true)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    assert.equal(actor.spellSlots[1].value,0)
    assert.equal(sim.isActionAvailable(bead,state.options,actor),false)
    assert.equal(actor.pools[bead.costs[0].key] ?? bead.costs[0].remaining,1)
    const second=owner([necklace,spell],"cleric")
    const ctx=trial(second,monster("other","humanoid"))
    second.spellSlots={1:{value:1,max:1}}
    second.actionSlotsRemaining=1
    second.turnSpellCast={}
    assert.equal(ctx.sim.resolveTurnAction(ctx.state,second,devices(second).find(a=>a.effect?.kind==="bless"),ctx.roller,ctx.roundStats),true)
    assert.equal(second.actionSlotsRemaining,1)
    assert.equal(second.bonusSpent,true)
    assert.equal(second.spellSlots[1].value,1)
    assert.equal(ctx.sim.isActionAvailable(second.actions.find(a=>a.sourceId===spell.id),ctx.state.options,second),false)
})
check("prayer beads use the inscribed counts and require a qualified attuned wearer",()=>{
    const necklace=item("necklace-of-prayer-beads")
    assert.equal(devices(owner([necklace],"wizard")).length,0)
    for (const klass of ["cleric","druid","paladin"]) {
        const actor=owner([necklace],klass)
        const ctx=trial(actor)
        const skills=devices(actor)
        assert.equal(skills.length,5)
        assert.ok(skills.every(a=>a.actionSlot==="bonus" && !a.consumesSpellSlot && a.costs.length===1))
        const ready=skills.filter(a=>ctx.sim.isActionAvailable(a,ctx.state.options,actor))
        assert.deepEqual(ready.map(a=>a.srd.key).sort(),["cure-wounds","lesser-restoration","shining-smite"])
    }
    necklace.system.attuned=false
    assert.equal(devices(owner([necklace],"cleric")).length,0)
})
check("prayer beads share one curing use with Lesser Restoration and heal at second level",()=>{
    const necklace=item("necklace-of-prayer-beads")
    for(const key of ["cure-wounds","lesser-restoration"]) {
        const actor=owner([necklace],"cleric")
        const {sim,state,roller,roundStats}=trial(actor,monster("foe","humanoid"))
        const spells=devices(actor)
        const action=spells.find(a=>a.srd.key===key)
        const slots=structuredClone(actor.spellSlots)
        if(key==="cure-wounds") actor.currentHP=1
        else actor.conditions.push({id:"poisoned"})
        assert.equal(sim.resolveTurnAction(state,actor,action,roller,roundStats),true)
        assert.equal(actor.bonusSpent,true)
        if(key==="cure-wounds") assert.equal(actor.currentHP,3+actor.srd.mod)
        assert.ok(!actor.conditions.some(c=>c.id==="poisoned"))
        actor.bonusSpent=false
        actor.turnSpellCast={}
        for (const spell of spells.filter(a=>["cure-wounds","lesser-restoration"].includes(a.srd.key)))
            assert.ok(!sim.isActionAvailable(spell,state.options,actor))
        assert.ok(sim.isActionAvailable(spells.find(a=>a.srd.key==="shining-smite"),state.options,actor))
        assert.deepEqual(actor.spellSlots,slots)
        assert.equal(actor.resourcesUsed,1)
        assert.equal(necklace.system.uses.spent,0)
    }
})
check("Blessing and Favor beads have independent pools, Bless uses the regular concentration effect",()=>{
    const necklace=item("necklace-of-prayer-beads")
    const activities=necklace.system.activities
    activities.JEZSgGmMUnJjLZnY.uses.max="2"
    activities.JEZSgGmMUnJjLZnY.uses.spent=1
    activities.Cgqj8eZR8ZiKtnsS.uses.max="1"
    const actor=owner([necklace],"druid")
    const {sim,state,roller,roundStats}=trial(actor,monster("foe","humanoid"))
    const blessing=devices(actor).find(a=>a.effect?.kind==="bless")
    const favor=devices(actor).find(a=>a.srd?.key==="greater-restoration")
    assert.ok(blessing && favor)
    assert.equal(sim.resolveTurnAction(state,actor,blessing,roller,roundStats),true)
    assert.ok(actor.concentration)
    assert.ok(actor.activeEffects.some(e=>e.kind==="bless" && e.attackBonusFormula==="1d4" && e.saveBonusFormula==="1d4"))
    assert.equal(actor.pools[blessing.costs[0].key],0)
    actor.bonusSpent=false
    actor.turnSpellCast={}
    assert.ok(sim.isActionAvailable(favor,state.options,actor))
    actor.conditions.push({id:"petrified"})
    assert.equal(sim.resolveTurnAction(state,actor,favor,roller,roundStats),false)
    assert.ok(sim.isActionAvailable(favor,state.options,actor))
})
check("a reachable dying ally takes priority over a Blessing bead without wasting a spell slot",()=>{
    const necklace=item("necklace-of-prayer-beads")
    necklace.system.activities.JEZSgGmMUnJjLZnY.uses.max="1"
    const actor=owner([necklace],"cleric")
    const ally=new CombatantModel({id:"ally",team:"party",position:{x:1,y:0},currentHP:0,maxHP:20,lifeState:"unstable"})
    const {sim,state,roller,roundStats}=trial(actor,ally,monster("foe","humanoid"))
    const action=sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})
    assert.equal(action?.srd?.key,"cure-wounds")
    assert.equal(sim.resolveTurnAction(state,actor,action,roller,roundStats),true)
    assert.ok(ally.currentHP>0 && ally.lifeState==="active")
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!actor.concentration)
})
check("pouring oil consumes a vial within reach and creates eight hours of Grease, not a spell cast",()=>{
    const oil=item("oil-of-slipperiness")
    Object.assign(oil.system,{equipped:false,quantity:2})
    oil.system.uses.spent=1
    const actor=owner([oil])
    const foe=monster("foe","humanoid")
    const ctx=trial(actor,foe)
    const [action]=devices(actor)
    assert.equal(action?.srd?.key,"grease")
    assert.equal(action.actionSlot,"action")
    assert.equal(action.range,5)
    assert.ok(!action.tags.includes("spell"))
    assert.deepEqual(srdTargets({...ctx,action}),[])
    assert.equal(ctx.sim.resolveTurnAction(ctx.state,actor,action,ctx.roller,ctx.roundStats),false)
    assert.equal(actor.resourcesUsed,0)
    foe.position.x=1
    assert.equal(ctx.sim.resolveTurnAction(ctx.state,actor,action,ctx.roller,ctx.roundStats),true)
    const entry=ctx.state.srdZones.find(e=>e.key==="grease")
    assert.equal(entry.remaining,4800)
    assert.equal(entry.zone.shape,"square")
    assert.equal(entry.zone.radius,5)
    assert.ok(foe.conditions.some(c=>c.id==="prone"))
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!ctx.sim.isActionAvailable(action,ctx.state.options,actor))
    assert.equal(oil.system.quantity,2)
    assert.equal(oil.system.uses.spent,1)
    oil.system.quantity=1
    assert.equal(devices(owner([oil])).length,0)
    oil.system.quantity=2
    oil.system.identified=false
    assert.equal(devices(owner([oil])).length,0)
})
check("Wand of Fear Command enforces hearing, language and type, costs one charge and makes the target grovel on its turn",()=>{
    const wand=item("wand-of-fear")
    wand.system.uses.spent=6
    const actor=owner([wand])
    const foe=monster("foe","humanoid")
    const zombie=monster("zombie","undead")
    const ctx=trial(actor,foe,zombie)
    const [action]=devices(actor).filter(a=>a.srd?.key==="command")
    const cone=devices(actor).find(a=>a.srd?.key==="wand-fear-cone")
    assert.ok(action && cone)
    assert.equal(action.saveDC,15)
    assert.equal(action.costs[0].cost,1)
    assert.equal(cone.costs[0].cost,2)
    assert.equal(action.costs[0].key,cone.costs[0].key)
    assert.ok(!ctx.sim.isActionAvailable(cone,ctx.state.options,actor))
    actor.srd.languages=["common"]
    foe.srd.languages=["elvish"]
    assert.deepEqual(srdTargets({...ctx,action}),[])
    foe.srd.languages.push("common")
    foe.conditions.push({id:"deafened"})
    assert.deepEqual(srdTargets({...ctx,action}),[])
    foe.conditions=[]
    assert.deepEqual(srdTargets({...ctx,action}),[foe])
    foe.concentration={id:"still-here"}
    assert.equal(ctx.sim.resolveTurnAction(ctx.state,actor,action,ctx.roller,ctx.roundStats),true)
    assert.ok(!foe.conditions.some(c=>c.id==="incapacitated" || c.id==="prone"))
    assert.equal(foe.concentration?.id,"still-here")
    assert.equal(foe.reactionAvailable,true)
    ctx.sim.runTurn(ctx.state,foe,ctx.roller,ctx.roundStats)
    assert.ok(foe.conditions.some(c=>c.id==="prone"))
    assert.equal(foe.movementSpent,0)
    assert.ok(!foe.srdEffects.some(e=>e.key==="command"))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(wand.system.uses.spent,6)
    assert.ok(!ctx.sim.isActionAvailable(action,ctx.state.options,actor))
})
check("Wand of Fear cone spends two charges, forces Dash, denies reactions and allows an end-of-turn save even in sight",()=>{
    const wand=item("wand-of-fear")
    wand.system.uses.spent=5
    const actor=owner([wand])
    const foe=monster("foe","humanoid")
    foe.speed=30
    const ctx=trial(actor,foe)
    const cone=devices(actor).find(a=>a.srd?.key==="wand-fear-cone")
    assert.equal(cone?.saveDC,15)
    assert.equal(cone.areaSize,60)
    assert.equal(cone.aoeShape,"cone")
    assert.ok(!cone.tags.includes("spell"))
    assert.equal(ctx.sim.resolveTurnAction(ctx.state,actor,cone,ctx.roller,ctx.roundStats),true)
    assert.equal(actor.resourcesUsed,2)
    assert.ok(!actor.concentration)
    assert.ok(foe.conditions.some(c=>c.id==="frightened"))
    assert.equal(foe.reactionAvailable,false)
    ctx.sim.runTurn(ctx.state,foe,new DiceRoller(()=>.99),ctx.roundStats)
    assert.equal(foe.actionUses.Dash,1)
    assert.equal(foe.movementSpent,60)
    assert.equal(foe.position.x,14)
    assert.ok(!foe.conditions.some(c=>c.id==="frightened"))
    assert.equal(foe.reactionAvailable,true)
    assert.ok(devices(actor).every(a=>!ctx.sim.isActionAvailable(a,ctx.state.options,actor)))
})
check("cloak of arachnida doubles Web area once and protects its wearer only while attuned",()=>{
    const cloak=item("cloak-of-arachnida")
    const actor=owner([cloak])
    const target=monster("foe","humanoid")
    const ctx=trial(actor,target)
    const [action]=devices(actor)
    assert.equal(action.saveDC,13)
    assert.ok(actor.resistances.includes("poison"))
    ctx.sim.resolveTurnAction(ctx.state,actor,action,ctx.roller,ctx.roundStats)
    const entry=ctx.state.srdZones.find(e=>e.key==="web")
    assert.ok(Math.abs(entry.zone.radius**2-200)<1e-6)
    assert.ok(!ctx.sim.isActionAvailable(action,ctx.state.options,actor))
    zoneTrigger({...ctx,action,key:"web",rule:entry.rule},entry,actor,"start")
    assert.ok(!actor.conditions.some(c=>c.id==="restrained"))
    cloak.system.attuned=false
    const plain=owner([cloak])
    assert.equal(devices(plain).length,0)
    assert.ok(!plain.srd.webWalker && !plain.resistances.includes("poison"))
})
check("elemental rings restrict domination and unlock only after participation in a matching kill",()=>{
    for(const element of ["air","water","earth","fire"]) {
        const ring=item("ring-of-"+element+"-elemental-command")
        const original=owner([ring])
        const actor=original.cloneForRun()
        const target=monster(element+"-elemental","elemental")
        const other=monster("mephit","elemental")
        const ctx=trial(actor,target,other)
        const dominate=devices(actor).find(a=>a.srd.key==="dominate-monster")
        const extra=devices(actor).filter(a=>a!==dominate)
        assert.ok(dominate && extra.length>=3,element)
        assert.deepEqual(srdTargets({...ctx,action:dominate}).map(t=>t.id),[target.id])
        const usable=a=>ctx.sim.isActionAvailable(a,ctx.state.options,actor)
        assert.equal(usable(dominate),true)
        assert.equal(extra.some(usable),false)
        const mode={}
        srdEvent(ctx,"attackMode",{mode,target,action:{tags:[]}})
        assert.equal(mode.advantage,true)
        const hit=new CombatActionModel({type:"damage",name:"damage",damageFormula:"1"})
        ctx.sim.applyDamage(ctx.state,actor,target,hit,1,ctx.roundStats)
        assert.equal(extra.some(usable),false)
        const ally=new CombatantModel({team:"party",id:"ally",maxHP:20})
        ctx.sim.applyDamage(ctx.state,ally,target,hit,40,ctx.roundStats)
        assert.ok(extra.every(usable))
        assert.ok(!ctx.sim.isActionAvailable(extra[0],ctx.state.options,original))
        assert.equal(ring.system.uses.spent,0)
        assert.ok(extra.every(a=>a.costs[0].key===dominate.costs[0].key))
        ring.system.attuned=false
        assert.equal(devices(owner([ring])).length,0)
    }
})
check("an elemental slain without the wearer's help does not unlock the ring",()=>{
    const actor=owner([item("ring-of-fire-elemental-command")])
    const target=monster("fire-elemental","elemental")
    const ally=new CombatantModel({team:"party",id:"ally",maxHP:20})
    const ctx=trial(actor,target,ally)
    const fireball=devices(actor).find(a=>a.srd.key==="fireball")
    assert.ok(fireball)
    ctx.sim.applyDamage(ctx.state,ally,target,new CombatActionModel({type:"damage",damageFormula:"40"}),40,ctx.roundStats)
    assert.equal(ctx.sim.isActionAvailable(fireball,ctx.state.options,actor),false)
})
check("animal devices check creature type, intelligence and innate swimming speed",()=>{
    const actor=owner([item("trident-of-fish-command"),item("ring-of-animal-influence")])
    const fish=monster("fish","beast",{int:2,swim:30})
    const wolf=monster("wolf","beast",{int:3})
    const octopus=monster("octopus","beast",{int:4,swim:60})
    const ctx=trial(actor,fish,wolf,octopus,monster("other","humanoid",{int:2,swim:30}))
    for (const [key,expected] of [["dominate-beast",["fish","octopus"]],["animal-friendship",["fish","wolf"]],["fear",["fish","wolf"]]]) {
        const action=devices(actor).find(a=>a.srd.key===key)
        assert.ok(action,key)
        assert.deepEqual(srdTargets({...ctx,action}).map(t=>t.id),expected)
    }
})
check("the boots and ring only target their wearer, even when another creature is closer to the hazard",()=>{
    const actor=owner([item("boots-of-levitation"),item("ring-of-jumping")])
    const ctx=trial(actor,monster("foe","humanoid"))
    ctx.state.srdZones=[{zone:{kind:"difficultTerrain"}}]
    assert.equal(devices(actor).length,2)
    for(const action of devices(actor)) {
        assert.deepEqual(srdTargets({...ctx,action}).map(t=>t.id),[actor.id])
        assert.equal(action.costs.length,0)
        if(action.srd.key==="jump") assert.equal(action.actionSlot,"bonus")
    }
})
check("light from the ring requires dim light or darkness, Faerie Fire spends one charge",()=>{
    const actor=owner([item("ring-of-shooting-stars")])
    const ctx=trial(actor,monster("foe","humanoid"))
    const actions=devices(actor)
    assert.equal(actions.length,3)
    for (const bright of [true,false]) {
        ctx.state.world=createSceneRuntime(captureScene({width:900,height:600,grid:{type:1,size:100,units:"ft",distance:5},
            environment:{globalLight:{enabled:bright,bright},darknessLevel:bright?0:1}}))
        for(const a of actions) {
            if(a.srd.key==="faerie-fire") assert.equal(a.costs[0].cost,1)
            else {
                assert.equal(a.costs.length,0)
                assert.equal(srdTargets({...ctx,action:a}).length>0,!bright,a.srd.key)
            }
        }
    }
})
check("class prerequisites, identification and attunement gate the same staff",()=>{
    const staff=item("staff-of-fire")
    const has=klass=>devices(owner([staff],klass)).some(a=>a.srd?.key==="fireball")
    assert.ok(has("wizard") && has("druid"))
    assert.ok(!has("fighter") && !has("cleric"))
    for (const flag of ["equipped","attuned","identified"]) {
        staff.system[flag]=false
        assert.ok(!has("wizard"),flag)
        staff.system[flag]=true
    }
})
check("a device with unsupported casts reports the limit at Actor import",()=>{
    const device=item("wand-of-wonder")
    assert.ok(owner([device],"wizard").warnings.some(w=>w.includes(device.name)))
})
check("a helm spends the matching gem, while a cape spends its daily use",()=>{
    const helm=item("helm-of-brilliance")
    const cape=item("cape-of-the-mountebank")
    const actor=owner([helm,cape])
    const actions=devices(actor)
    const sim=new EncounterSimulator()
    const fire=actions.find(a=>a.srd.key==="fireball")
    const day=actions.find(a=>a.srd.key==="daylight")
    const door=actions.find(a=>a.srd.key==="dimension-door")
    assert.ok(fire && day && door)
    assert.equal(fire.saveDC,18)
    sim.consumeAction(actor,fire)
    assert.ok(!sim.isActionAvailable(fire,sim.options,actor))
    assert.ok(sim.isActionAvailable(day,sim.options,actor))
    sim.consumeAction(actor,door)
    assert.ok(!sim.isActionAvailable(door,sim.options,actor))
})
check("Eyes of Charming require mutual sight",()=>{
    const actor=owner([item("eyes-of-charming")])
    const target=owner([])
    target.id="enemy"
    target.team="enemy"
    const sim=new EncounterSimulator()
    const state=new SimulationState({combatants:[actor,target],options:sim.options})
    const [cast]=devices(actor)
    assert.ok(cast && sim.canActionAffectAnyTarget(state,actor,cast))
    target.conditions.push({id:"blinded"})
    assert.ok(!sim.canActionAffectAnyTarget(state,actor,cast))
})
check("a wand uses its own last charge in an AI turn, including on an NPC",()=>{
    const wand=item("wand-of-magic-missiles")
    wand.system.attuned=false
    wand.system.uses.spent=6
    for (const type of ["npc","character"]) {
        const actor=owner([wand],"fighter",type)
        const [cast]=devices(actor)
        assert.equal(cast?.srd?.key,"magic-missile")
        assert.equal(cast.consumesSpellSlot,false)
        const target=new CombatantModel({id:"foe",team:"enemy",maxHP:40,position:{x:10,y:0},actions:[]})
        const sim=new EncounterSimulator({combatants:[actor,target],options:{seed:"wand",useTacticalVariance:false,maxRounds:2}})
        const result=sim.runOnce(0)
        assert.equal(result.party[0].actionUses[cast.name],1)
        assert.ok(result.enemies[0].currentHP<40)
        assert.deepEqual(result,sim.runOnce(0))
        assert.equal(wand.system.uses.spent,6)
    }
})
check("scalable wands use the least charges for a plausible finish, without changing the base activity",()=>{
    for (const [key,hp,charges,damage] of [
        ["magic-missiles",8,1,8],["magic-missiles",17,3,17],["magic-missiles",80,1,12],
        ["fireballs",35,3,35],["lightning-bolts",35,3,35]
    ]) {
        const wand=item("wand-of-"+key)
        const actor=owner([wand],"wizard")
        const [cast]=devices(actor)
        const target=new CombatantModel({id:"foe",team:"enemy",maxHP:hp,position:{x:8,y:0},actions:[]})
        const sim=new EncounterSimulator({combatants:[actor,target]})
        const state=new SimulationState({combatants:[actor,target],options:{...sim.options,useTacticalVariance:false}})
        state.round=1
        const cost=cast.costs[0]
        const slots=structuredClone(actor.spellSlots)
        assert.equal(sim.chooseAction(state,actor),cast)
        sim.resolveTurnAction(state,actor,cast,new DiceRoller(()=>.5),sim.createRoundStats(state))
        assert.equal(actor.pools[cost.key],7-charges,key+" "+hp)
        assert.equal(target.currentHP,hp-damage,key+" damage")
        assert.equal(cost.cost,1)
        assert.deepEqual(actor.spellSlots,slots)
        assert.equal(wand.system.uses.spent,0)
    }
})
check("an embedded Cast spell never bypasses a device while an independent spell survives",()=>{
    const wand=item("wand-of-fireballs")
    const granted=item("fireball","spells"), learned=item("fireball","spells")
    granted.id="granted"
    granted.system.sourceItem=wand.type+":"+wand.system.identifier
    const actor=owner([granted,learned,wand],"wizard")
    const spells=actor.actions.filter(a=>a.srd?.key==="fireball")
    assert.equal(spells.length,2)
    assert.equal(devices(actor)[0]?.saveDC,15)
    assert.equal(spells.filter(a=>a.consumesSpellSlot).length,1)
    wand.system.attuned=false
    assert.equal(owner([granted,wand],"wizard").actions.filter(a=>a.srd?.key==="fireball").length,0)
})
check("AI can drink a healing potion when critically injured, not at full HP",()=>{
    const actor=owner([item("potion-of-healing")])
    const sim=new EncounterSimulator()
    const state=new SimulationState({combatants:[actor],options:sim.options})
    const [heal]=devices(actor)
    assert.notEqual(sim.chooseAction(state,actor),heal)
    actor.currentHP=1
    assert.equal(sim.chooseAction(state,actor),heal)
    state.combatants.push(new CombatantModel({id:"far",team:"party",position:{x:12,y:0},maxHP:60,currentHP:0}),
        new CombatantModel({id:"foe",team:"enemy",position:{x:1,y:0},maxHP:60}))
    assert.equal(sim.chooseAction(state,actor),heal)
})
check("four healing potions use their pack formulas, heal a fallen ally and deplete the local stack",()=>{
    let checked=0
    for (const potion of packs.items.filter(i=>i.type==="consumable" && /^potion-of-.*healing$/.test(i.system.identifier))) {
        checked++
        const source=item(potion.system.identifier)
        source.system.quantity=2
        const actor=owner([source])
        const heal=devices(actor).find(a=>a.type==="heal")
        assert.ok(heal,source.name)
        const h=Object.values(source.system.activities)[0].healing
        assert.equal(heal.healingFormula.replaceAll(" ",""),h.number+"d"+h.denomination+"+"+h.bonus)
        const ally=new CombatantModel({id:"ally",team:"party",position:{x:1,y:0},maxHP:60,currentHP:0})
        const sim=new EncounterSimulator()
        const state=new SimulationState({combatants:[actor,ally],options:sim.options})
        sim.resolveHealing(state,actor,heal,new DiceRoller(()=>.5),sim.createRoundStats(state))
        assert.ok(ally.currentHP>0)
        assert.ok(sim.isActionAvailable(heal,state.options,actor))
        sim.consumeAction(actor,heal)
        assert.ok(!sim.isActionAvailable(heal,state.options,actor))
        assert.equal(source.system.quantity,2)
    }
    assert.equal(checked,4)
})

check("Main purchase provenance preserves 2014 consumables for direct and world sources, with one lookup and no mutation",async t=>{
    const {existsSync}=await import("node:fs")
    const path=new URL("../../../rebreya-main/scripts/infrastructure/foundry/purchase-basket-operations.js",import.meta.url)
    if(!existsSync(path)) return t.skip("Main unavailable")
    const {PurchaseBasketFoundryOperations}=await import(path)
    const potion=item("potion-of-healing")
    const source=potion._stats.compendiumSource
    let lookups=0
    const world={...potion,uuid:"Item.potion"}
    const old=globalThis.game
    globalThis.game={items:{get:id=>{lookups++;if(id==="potion")return world}}}
    t.after(()=>{globalThis.game=old})
    for(const uuid of [source,world.uuid]) {
        const ops=new PurchaseBasketFoundryOperations({
            gameProvider:()=>({actors:new Map([["buyer",{id:"buyer",documentName:"Actor",system:{currency:{gp:100}},items:[]}]])}),
            fromUuid:()=>({documentName:"Item",uuid,toObject:()=>structuredClone(potion)})})
        const order=await ops.prepare({transactionId:"purchase",actorId:"buyer",
            rows:[{rowId:"potion",quantity:2,unitPrice:{value:10,denomination:"gp"},sourceUuid:uuid}]})
        const data={...order.items[0].itemData,id:"stack",uuid:"Actor.buyer.Item.stack"}
        delete data.flags.core
        const original=structuredClone(data)
        const heal=owner([data]).actions.find(a=>a.tags.includes("potion"))
        assert.ok(heal,uuid)
        assert.equal(heal.costs[0].remaining,2)
        assert.equal(heal.sourceId,"stack")
        assert.deepEqual(data,original)
        assert.equal(lookups,Number(uuid===world.uuid))
        for (const change of [d=>d.system.quantity=0,d=>d._stats={compendiumSource:"Compendium.fake.items.Item.123"},
            d=>d.system.source.rules="2024",d=>d.flags["rebreya-main"].purchaseBasketTransaction.sourceUuid="Item.missing"]) {
            const copy=structuredClone(data)
            change(copy)
            assert.ok(!owner([copy]).actions.some(a=>a.tags.includes("potion")))
        }
        lookups=0
    }
})

check("Cape of the Mountebank can rescue an adjacent ally for one item use and no spell slot",()=>{
    const caster=owner([item("cape-of-the-mountebank")])
    const ally=owner([])
    ally.id=ally.baseId="friend"
    ally.currentHP=3
    const foe=monster("foe","humanoid")
    const {sim,state,roller,roundStats}=trial(caster,ally,foe)
    caster.position={x:3,y:0}
    ally.position={x:4,y:0}
    for (const c of state.combatants) c.engaged=true
    const action=devices(caster).find(a=>a.srd?.key==="dimension-door")
    const slots=structuredClone(caster.spellSlots)
    action.srd.destination={x:20,y:0}
    assert.ok(sim.resolveTurnAction(state,caster,action,roller,roundStats))
    assert.equal(caster.position.x,20)
    assert.ok(sim.distance(state,caster,ally)<=5)
    assert.notDeepEqual(caster.position,ally.position)
    assert.deepEqual(caster.spellSlots,slots)
    assert.equal(caster.resourcesUsed,1)
    assert.equal(sim.isActionAvailable(action,state.options,caster),false)
})

check("a spent Wand of Polymorph remains spent during and after a self transformation with its own projectiles",()=>{
    const wand=item("wand-of-polymorph")
    wand.system.uses.spent=6
    const actor=owner([wand],"wizard"),foe=monster("foe","humanoid")
    actor.level=9
    actor.position={x:1,y:1}
    foe.position={x:9,y:1}
    const {sim,state,roller,roundStats}=trial(actor,foe)
    const use=devices(actor).find(a=>a.srd?.key==="polymorph")
    assert.ok(use)
    const cost=use.costs[0]
    assert.equal(cost.remaining,1)
    actor.actionSlotsRemaining=1
    use.srd.formTarget="ally"
    use.srd.formProfile="giant-ape"
    const before=structuredClone(actor.spellSlots)
    assert.ok(sim.resolveTurnAction(state,actor,use,roller,roundStats))
    const form=actor.srdEffects.find(e=>e.form)
    assert.equal(form.profile,"giant-ape")
    assert.equal(form.original.pools[cost.key],0)
    assert.ok(actor.pools["npc:thrown"]>0)
    assert.ok(!actor.actions.includes(use))
    assert.ok(!sim.isActionAvailable(use,state.options,actor))
    actor.actionSlotsRemaining=1
    assert.ok(!sim.resolveTurnAction(state,actor,use,roller,roundStats))
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.resourceUses[wand.name],1)
    sim.endConcentration(state,actor)
    assert.equal(actor.pools[cost.key],0)
    assert.ok(actor.actions.includes(use) && !sim.isActionAvailable(use,state.options,actor))
    assert.deepEqual(actor.spellSlots,before)
})
