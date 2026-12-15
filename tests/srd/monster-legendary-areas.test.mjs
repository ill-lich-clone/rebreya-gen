import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {attach,has} from "../../scripts/srd/core.mjs"

const check=(name,fn)=>test(name,{skip:!existsSync(packDirectory)},fn)
const at=(x,y=2,z=0)=>({x,y,elevation:z,levelId:"base"})
const unit=(name,team,x,y,kind="humanoid")=>{
    const t=fighter(name,team,[],{position:at(x,y),start:true})
    t.srd.kind=kind
    return t
}
async function encounter(name,opts={}) {
    const c=power(await monster(name),null,{x:5,...opts})
    const {actor,state,sim,roundStats}=c
    const action=actor.actions.find(a=>a.actionSlot==="legendary" && a.type==="save")
    assert.ok(action?.executable)
    actor.legendaryActionsRemaining=3
    actor.actionSlotsRemaining=0
    const strike=(n=.5)=>sim.resolveOffense(state,actor,action,dice(n),roundStats)
    return {...c,action,strike}
}

check("legendary wings never hit their source, hit allies, and deal no damage on a save",async()=>{
    const ally=unit("friend","party",4,5),enemy=unit("enemy2","enemy",5,4)
    const c=await encounter("Adult Red Dragon",{extra:[ally,enemy]})
    const {actor,target,action,state,sim}=c
    target.saveBonuses.dex=-80
    enemy.saveBonuses.dex=90
    ally.saveBonuses.dex=-80
    const hp=actor.currentHP,legend=actor.legendaryActionsRemaining
    assert.equal(action.saveDC,22)
    assert.equal(action.legendaryCost,2)
    assert.deepEqual(sim.chooseTargets(state,actor,action).map(t=>t.id).sort(),[ally.id,enemy.id,target.id].sort())
    c.strike()
    assert.equal(actor.currentHP,hp)
    assert.equal(actor.legendaryActionsRemaining,legend-2)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!has(actor,"prone"))
    assert.equal(enemy.currentHP,enemy.maxHP)
    assert.ok(!has(enemy,"prone"))
    for (const t of [target,ally]) {
        assert.equal(t.maxHP-t.currentHP,16)
        assert.ok(has(t,"prone"))
    }
})
check("resolving the real wing attack can lift the dragon, subject to reach reactions, flight speed and ceiling",async()=>{
    for (const cap of [20,90]) {
        const c=await encounter("Adult Red Dragon",{x:4,ceiling:cap})
        const {actor,state,target}=c
        actor.movementSpent=40
        actor.movementBonusFeet=40
        actor.disengaged=true
        actor.movement.fly=30
        actor.depth=3
        target.actions=[attack(5)]
        target.reactionAvailable=true
        target.saveBonuses.dex=80
        const hp=actor.currentHP
        c.strike(.9)
        assert.equal(actor.flying,true)
        assert.equal(actor.position.elevation,Math.min(15,cap-15))
        assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
        assert.equal(actor.movementSpent,40)
        assert.equal(actor.movementBonusFeet,40)
        assert.ok(actor.disengaged)
        assert.equal(actor.currentHP,hp-(cap===90?5:0))
        assert.equal(target.reactionAvailable,cap!==90)
    }
    const c=await encounter("Adult Red Dragon")
    c.actor.conditions.push({id:"grappled"})
    c.strike()
    assert.equal(c.actor.position.elevation,0)
    assert.ok(has(c.target,"prone"))
})
check("wings use only the real SRD attack, even after localization, and respect a changed damage formula",async()=>{
    const doc=await rawMonster("Adult Red Dragon")
    const item=doc.items.find(i=>i.system.identifier==="wing-attack")
    item.name="Локализованный приём"
    const data=Object.values(item.system.activities)[0]
    data.name="Локальное имя"
    data.damage.parts[0].number=3
    const get=()=>Adapter.fromActor(doc,{team:"enemy"}).actions.find(a=>a.sourceId===item.id)
    const wing=get()
    assert.ok(wing.srd?.wingAttack && wing.isAoE && wing.areaOrigin==="self")
    assert.match(wing.damageFormula,/3d6/)
    item.system.source.rules="2024"
    assert.ok(!get()?.srd?.wingAttack)
    item.system.source.rules="2014"
    data.disabled=true
    assert.ok(!get()?.srd?.wingAttack)
})

check("lich Disrupt Life is centered on the lich, excludes all undead and respects a solid wall",async()=>{
    const dead=unit("revenant","enemy",2,4,"undead")
    const living=unit("helper","party",2,3)
    const far=unit("far","enemy",8,3)
    const closed=unit("hidden-foe","enemy",1,5)
    const c=await encounter("Lich",{x:5,extra:[dead,living,far,closed],walls:[{c:[0,500,700,500],move:1,sight:1,light:1,sound:1}]})
    const {actor,target,action,sim,state}=c
    target.saveBonuses.con=-70
    living.saveBonuses.con=70
    assert.equal(action.legendaryCost,3)
    assert.equal(action.areaOrigin,"self")
    assert.ok(action.srd?.disruptLife && action.srd.magical)
    assert.deepEqual(sim.chooseTargets(state,actor,action).map(t=>t.id).sort(),[living.id,target.id].sort())
    c.strike()
    assert.equal(actor.legendaryActionsRemaining,0)
    assert.ok(target.currentHP<target.maxHP)
    assert.equal(living.maxHP-living.currentHP,Math.floor((target.maxHP-target.currentHP)/2))
    for(const t of [actor,dead,closed,far]) assert.equal(t.currentHP,t.maxHP)
})
check("lich does not spend a legendary slot on only undead or out-of-radius enemies",async()=>{
    const c=await encounter("Lich",{extra:[unit("far","enemy",8,3)]})
    c.target.srd.kind="undead"
    c.actor.actions=[c.action]
    assert.ok(!c.sim.chooseLegendaryAction(c.state,c.actor))
})

check("the installed twenty adult and ancient dragons use their own wing radius, slot, damage and save",async()=>{
    for(const age of ["Adult","Ancient"]) for(const color of ["Black","Blue","Brass","Bronze","Copper","Gold","Green","Red","Silver","White"]){
        const name=age+" "+color+" Dragon"
        const actor=await monster(name)
        const areas=actor.actions.filter(a=>a.srd?.wingAttack)
        assert.equal(areas.length,1,name)
        const [wing]=areas
        assert.equal(wing.areaSize,age==="Adult"?10:15,name)
        assert.equal(wing.range,wing.areaSize)
        assert.ok(wing.damageFormula && wing.saveDC>0 && !wing.tags.includes("saveHalf"))
        assert.equal(wing.actionSlot,"legendary")
        assert.equal(wing.legendaryCost,2)
        assert.equal(wing.conditionPayload?.id,"prone")
    }
})

check("mixed-reach multiattacks close for the very first bite when possible without buying a second action",async()=>{
    for (const [name,x,stuck] of [["Nalfeshnee",4,false],["Nalfeshnee",4,true],["Adult Red Dragon",6,false]]){
        const c=power(await monster(name),null,{x})
        const {sim,state,actor,target,roundStats}=c
        target.currentHP=target.maxHP=300
        target.saveBonuses.wis=-50
        state.options.showDebugRun=true
        if (name.includes("Dragon"))
            for (const a of actor.actions) if (a.recharge) a.rechargeCharged=false
        if (stuck) {
            actor.conditions.push({id:"grappled"})
            // Hold the decision to a multiattack. Escape by teleport is a
            // valid alternative but would not exercise the reach check.
            actor.actions=actor.actions.filter(a=>!a.srd?.teleport)
        }
        sim.runTurn(state,actor,dice(.5),roundStats)
        const names=state.log.filter(s=>s.includes("[attack]")).map(s=>s.match(/\((Bite|Claw)\):/u)?.[1])
        assert.deepEqual(names,stuck?["Claw","Claw"]:["Bite","Claw","Claw"],name)
        assert.equal(actor.actionUses.Multiattack,1)
        assert.ok(!actor.actionUses.Dash)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.movementSpent,stuck?0:name.includes("Dragon")?10:5)
    }
})

check("lich reserves Shield for hits that can hurt, including magical weapons, riders and resistance toggle",async()=>{
    const harmless=["mundane","vision","speed"]
    for(const mode of [...harmless,"magic","mixed","effect","disabled","save","enchantment","favor"]){
        const {actor:lich,target:pc,sim,state,roundStats}=await encounter("Lich",{x:2})
        const a=attack(5)
        a.damageType="piercing"
        a.damageParts=[{formula:"5",type:"piercing"}]
        a.tags.push("mwak")
        if (mode==="magic") a.tags.push("magicWeapon")
        if (mode==="mixed") a.damageParts.push({formula:"3",type:"fire"})
        if (mode==="effect") a.conditionPayload={id:"prone",supported:true}
        if (mode==="save") a.hitSave={condition:"stunned",dc:12,ability:"con"}
        if (mode==="enchantment") pc.srdEffects=[{key:"magic-weapon",actor:pc,target:pc,action:a}]
        const buff=key=>attach({actor:pc,action:{srd:{key},tags:["spell"]},state,sim},pc)
        if (mode==="vision" || mode==="favor") buff("darkvision")
        if (mode==="speed") buff("longstrider")
        if (mode==="favor") buff("divine-favor")
        state.options.useResistances=mode!=="disabled"
        pc.actions=[a]
        lich.reactionAvailable=true
        const slots=lich.spellSlots[1].value,hp=lich.currentHP
        const hit=sim.resolveAttackDamage(state,pc,lich,a,dice(.3),roundStats)
        const safe=harmless.includes(mode)
        assert.equal(lich.reactionAvailable,safe,mode)
        assert.equal(lich.spellSlots[1].value,safe?slots:slots-1,mode)
        assert.equal(hit,safe,mode)
        assert.equal(lich.currentHP,hp)
    }
})

check("a real level twenty barbarian projectile does not bait a lich into wasting a spell on immune damage",async()=>{
    const {withMediumPacks}=await import("../../tools/combat-medium.mjs")
    const {buildHero}=await import("../../scripts/heroes/hero-factory.mjs")
    await withMediumPacks(async catalog=>{
        const hero=Adapter.fromActor(await buildHero(catalog,{classId:"barbarian",level:20,choices:{weaponKit:"starting"}}),{team:"enemy"})
        const {actor:lich,target:pc,sim,state,roundStats}=await encounter("Lich",{x:6})
        const javelin=hero.actions.find(a=>a.srd?.thrownPool && a.srd.normalRange===30)
        assert.ok(javelin)
        Object.assign(pc,hero,{position:pc.position,id:pc.id,engaged:true,actionSlotsRemaining:1})
        pc.actions=[javelin]
        state.world.setTokens(state.combatants)
        lich.reactionAvailable=true
        const slots=lich.spellSlots[1].value,hp=lich.currentHP
        const selected=sim.chooseAction(state,pc)
        assert.ok(selected?.srd?.thrownPool)
        const pool=selected.srd.thrownPool,before=pc.pools[pool]
        sim.resolveTurnAction(state,pc,selected,dice(.21),roundStats)
        assert.equal(before-pc.pools[pool],2)
        assert.equal(lich.currentHP,hp)
        assert.equal(lich.spellSlots[1].value,slots)
        assert.ok(lich.reactionAvailable)
    })
})

check("a lich can stop a pregen's Divine Strike or Hurl Through Hell without consuming the blocked feature",async()=>{
    const {withMediumPacks}=await import("../../tools/combat-medium.mjs")
    const {buildHero}=await import("../../scripts/heroes/hero-factory.mjs")
    await withMediumPacks(async catalog=>{
        for(const classId of ["cleric","warlock","fighter"]) {
            const hero=Adapter.fromActor(await buildHero(catalog,{classId,level:20,choices:{weaponKit:"starting"}}),{team:"enemy"})
            const warlock=classId==="warlock"
            for(const mode of warlock?["ready","unprotected","spent","counter"]:["ready","unprotected","spent"]) {
                const {actor:lich,target:pc,sim,state,roundStats}=await encounter("Lich",{x:warlock?5:2})
                Object.assign(pc,hero.cloneForRun(),{position:pc.position,id:pc.id,engaged:true,actionSlotsRemaining:1})
                state.world.setTokens(state.combatants)
                const action=pc.actions.find(a=>a.tags.includes("weaponAttack") && !a.tags.includes("magicWeapon"))
                assert.ok(action)
                state.turn={actor:pc,state,sim,action,roundStats}
                const pool=pc.srd.poolKeys["hurl-through-hell"]
                const used="srd-"+state.srdTurn
                if(warlock) assert.equal(pc.pools[pool],1)
                if(classId==="cleric") assert.ok(pc.srd.features["divine-strike"])
                if(mode==="spent") {
                    if(warlock) pc.pools[pool]=0
                    else if(classId==="cleric") pc.turnRiderUses["divine-strike"]=used
                }
                const ready=mode!=="unprotected"
                lich.reactionAvailable=ready
                // A warlock who still has a reaction can counter Shield. Exercise both branches.
                pc.reactionAvailable=mode==="counter"
                state.options.showDebugRun=true
                const slots=lich.spellSlots[1].value,hp=lich.currentHP
                const face=lich.AC-action.attackBonus
                assert.ok(face>1 && face<20)
                const attempted=(mode==="ready" || mode==="counter") && classId!=="fighter"
                const blocked=attempted && mode!=="counter"
                const hit=sim.resolveAttackDamage(state,pc,lich,action,dice((face-.5)/20),roundStats)
                const label=classId+" "+mode
                assert.equal(hit,!blocked,label)
                assert.equal(lich.reactionAvailable,ready && !attempted,label)
                assert.equal(lich.spellSlots[1].value,slots-Number(attempted),label)
                assert.equal(state.log.some(l=>l.includes("Counterspell")),mode==="counter",label)
                assert.equal(pc.reactionAvailable,false,label)
                assert.equal(hp-lich.currentHP,classId==="cleric" && !ready?8:0,label)
                assert.equal(!!lich.srdIsolated,warlock && (!ready || mode==="counter"),label)
                if(warlock) assert.equal(pc.pools[pool],Number(blocked),label)
                if(classId==="cleric") assert.equal(pc.turnRiderUses["divine-strike"]===used,!blocked,label)
            }
        }
    })
})

check("only available secondary effects justify Shield on a physically immune target",async()=>{
    for(const mode of ["radiant","ranged","immune","pact","plain","curse","other","off-turn"]) {
        const {actor:lich,target:pc,sim,state,roundStats}=await encounter("Lich",{x:2})
        const a=attack(5)
        a.damageType="piercing"
        a.damageParts=[{formula:"5",type:"piercing"}]
        state.turn.actor=mode==="off-turn"?lich:pc
        if(["radiant","ranged","immune"].includes(mode)) pc.srd.features["radiant-strikes"]=true
        if(mode==="ranged") a.tags=["weaponAttack","ranged","rwak"]
        if(mode==="immune") lich.immunities.push("radiant")
        if(mode==="pact" || mode==="plain") pc.srd.features.lifedrinker=true
        if(mode==="pact") a.tags.push("pact-weapon")
        if(mode==="off-turn") pc.srd.features["divine-strike"]=true
        if(mode==="curse" || mode==="other") {
            lich.resistances=lich.resistances.filter(t=>t!=="necrotic")
            attach({state,actor:mode==="curse"?pc:lich,action:{srd:{key:"bestow-curse"}},sim},lich,{necrotic:true})
        }
        lich.reactionAvailable=true
        const protect=["radiant","pact","curse"].includes(mode)
        const slots=lich.spellSlots[1].value, hp=lich.currentHP
        assert.equal(sim.resolveAttackDamage(state,pc,lich,a,dice(.3),roundStats),!protect,mode)
        assert.equal(lich.spellSlots[1].value,slots-Number(protect),mode)
        assert.equal(lich.currentHP,hp,mode)
    }
})
