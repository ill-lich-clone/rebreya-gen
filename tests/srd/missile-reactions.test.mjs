import assert from "node:assert/strict"
import test from "node:test"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { FoundryActorAdapter } from "../../scripts/foundry-actor-adapter.mjs"
import { rollNpcStocks, remainingAmmo } from "../../scripts/combat/monster-ammunition.mjs"
import { srdEvent } from "../../scripts/srd/events.mjs"
import { dropObject, recoverObject } from "../../scripts/srd/objects.mjs"
import { readPacks } from "../heroes/srd-fixture.mjs"
import { fighter, item, setup } from "./duel.mjs"
import { encounter } from "./monster-duel.mjs"
import { check, item as gear, owner } from "./device-fixture.mjs"
import { verticalScene } from "./vertical-scene.mjs"

const key="uses:monks-focus"
const monk=()=>["deflect-attacks","martial-arts",item("monks-focus",{uses:{max:4,spent:0}})]
const missile=new CombatActionModel({type:"attack",name:"Shot",tags:["weaponAttack","ranged","projectile"],
    attackBonus:6,damageType:"piercing",damageFormula:"1d8 + 4",range:120})
const hit=(c,damage=1,action=missile,attackPart=action.attacks?.[0])=>
    srdEvent(c,"beforeDamage",{target:c.target,action,attackPart,damage})

check("all 76 ranged weapon strikes of the installed 337 NPCs use the actual projectile in each multiattack",async()=>{
    const c=setup([],monk()),m=c.target
    const {monsters}=await readPacks(["monsters"])
    let actors=0,shots=0,returns=0,back
    c.sim.resolveAttackDamage=(state,actor,target,action)=>{back=action}
    const invalid=[],duergar=[]
    for (const doc of monsters) {
        doc.id=doc._id
        doc._stats={...doc._stats,compendiumSource:"Compendium.dnd5e.monsters.Actor."+doc._id}
        const source=FoundryActorAdapter.fromActor(doc,{team:"party"})
        const before=shots
        for (const root of source.actions) {
            const parts=root.components?.length ? root.components : [root]
            for (const part of parts) {
                const a=part.componentActionId ? source.actions.find(x=>x.id===part.componentActionId) : part
                if (a?.type!=="attack" || !a.executable || a.disabled) continue
                for (const p of a.attacks) {
                    const tags=p.tags?.length ? p.tags : a.tags
                    if (!tags.includes("weaponAttack") || tags.includes("spell") ||
                        !tags.some(t=>t==="ranged" || t==="rwak")) continue
                    shots++
                    const label=doc.name+" / "+a.name
                    const boulder=["Giant Ape","Storm Giant","Stone Giant","Hill Giant","Frost Giant",
                        "Fire Giant","Cloud Giant"].includes(doc.name) && a.name==="Rock"
                    assert.ok(tags.includes("projectile") || boulder,label)
                    assert.equal(tags.includes("oversized"),boulder,label)
                    m.reactionAvailable=true
                    m.pools[key]=4
                    back=null
                    assert.equal(hit(c,1,a,p),0,label)
                    assert.equal(m.reactionAvailable,false,label)
                    assert.equal(m.pools[key],boulder ? 4 : 3,label)
                    assert.equal(!!back,!boulder,label)
                    if (!back) continue
                    returns++
                    if (doc._id==="iGBdQA3IuKsurcUy") duergar.push([a.sourceId,p.damageParts[0].type])
                    assert.equal(back.attackBonus,6,label)
                    assert.equal(back.damageParts.length,1,label)
                    assert.match(back.damageFormula,/^1d(8|10|12) \+ 2$/,label)
                    if (back.damageType!==p.damageParts[0].type || back.damageParts[0].type!==p.damageParts[0].type)
                        invalid.push(label+" "+back.damageType)
                }
            }
        }
        if (shots>before) actors++
    }
    assert.deepEqual(duergar,[["BtZSR7u0sdDGP5LT","piercing"]])
    assert.deepEqual([monsters.length,actors,shots,returns],[337,50,76,69])
    assert.deepEqual([actors-1,shots-duergar.length,returns-duergar.length],[49,75,68])
    assert.deepEqual(invalid,[])
})

test("a caught shot can target a nearby visible opponent when the archer is too far away",()=>{
    const second=fighter("second","party",[],{position:{x:12,y:1}})
    const third=fighter("third","party",[],{position:{x:9,y:1}})
    const ally=fighter("ally","enemy",[],{position:{x:13,y:1}})
    const c=setup([],monk(),[third,ally,second])
    c.target.position.x=14
    c.roller.d20Result=()=>({value:18,rolls:[18]})
    assert.equal(hit(c),0)
    assert.equal(c.target.pools[key],3)
    assert.ok(second.currentHP<120)
    assert.equal(ally.currentHP+third.currentHP+c.actor.currentHP,360)
    c.target.reactionAvailable=true
    second.hidden=true
    third.engaged=false
    assert.equal(hit(c),0)
    assert.equal(c.target.pools[key],3)
})

test("submerged returns have 20 feet of range, a solid wall prevents a return and neither spends ki",()=>{
    const region={id:"lake",flags:{"rebreya-gen":{water:{depth:40,surface:10}}},shapes:[{type:"rectangle",x:600,y:0,width:1700,height:1400}]}
    const wall={id:"stone",c:[350,0,350,1500],sight:20,move:20,light:20,sound:20}
    for(const [x,regions,walls,paid] of [[8,[region],[],false],[10,[],[wall],false],[10,[],[],true]]) {
        const c=verticalScene([],{enemy:monk(),regions,walls,x})
        if (regions.length) assert.ok(c.state.world.waterAt(c.target)?.full)
        assert.equal(hit(c),0)
        assert.equal(c.target.pools[key],paid ? 3 : 4)
    }
})

test("a low Dexterity can never turn deflection into extra damage",()=>{
    const c=setup([],monk())
    c.target.abilityMods.dex=-5
    c.target.level=3
    c.roller.die=()=>1
    assert.equal(hit(c,8),8)
    assert.equal(c.target.pools[key],4)
    assert.equal(c.target.reactionAvailable,false)
})

test("a held opponent and a shield block a catch, not a monk's reduction",()=>{
    const c=setup([],monk())
    c.target.srd.carriesShield=true
    c.target.srdHold={key:"grapple"}
    assert.equal(hit(c),0)
    assert.equal(c.target.pools[key],4)
    c.target.reactionAvailable=true
    delete c.target.srdHold
    assert.equal(hit(c),0)
    assert.equal(c.target.pools[key],3)
})

check("the final spear lands at the return destination once, even on a miss, with no second ammunition charge",async()=>{
    for (const result of [1,18]) {
        const c=await encounter("Guard","Spear",[],monk())
        const {actor,target,state}=c
        actor.position.x=6
        c.action=actor.actions.find(a=>a.srd?.thrownPool)
        rollNpcStocks(state,()=>0)
        const pool=c.action.srd.thrownPool
        actor.pools[pool]=1
        assert.equal(c.attack(19,result),0)
        assert.equal(target.pools[key],3)
        assert.equal(actor.pools[pool],0)
        assert.equal(remainingAmmo(actor).thrown.fired,1)
        assert.equal(state.srdObjects.length,1)
        assert.equal(state.srdObjects[0].position.x,6)
        actor.position.x=1
        recoverObject(c)
        assert.equal(actor.pools[pool],0)
        actor.position.x=6
        recoverObject(c)
        recoverObject(c)
        assert.equal(actor.pools[pool],1)
        assert.equal(state.srdObjects.length,0)
    }
})

const gloves=()=>gear("gloves-of-missile-snaring")
const wear=(change=()=>{},extra=[])=>{
    const g=gloves()
    change(g)
    const c=setup([])
    Object.assign(c.target,owner([g,...extra]),{team:"enemy",position:{x:3,y:1}})
    c.target.abilityMods.dex=2
    c.roller.die=()=>5
    return c
}
check("enchanted gloves need a verified equipped source and a working reaction, including Main purchases",()=>{
    for (const change of [()=>{},g=>{
        g.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"x",rowId:"y",sourceUuid:g._stats.compendiumSource}}}
        delete g._stats
    }]) {
        const c=wear(change)
        assert.equal(hit(c,10),3)
        assert.equal(hit(c,10),10)
        assert.equal(c.target.resourcesUsed,0)
        c.target.reactionAvailable=true
        assert.equal(hit(c,1),0)
        assert.equal(c.actor.currentHP,120)
        assert.equal(c.target.resourcesUsed,0)
    }
    const activity=g=>Object.values(g.system.activities)[0]
    for (const change of [g=>delete g._stats,g=>g._stats.compendiumSource="Item.foo",g=>g.type="weapon",
        g=>g.system.source.rules="2024",g=>g.system.magicAvailable=false,g=>g.system.quantity=0,g=>g.system.identified=false,
        g=>g.system.attuned=false,g=>g.system.equipped=false,g=>activity(g).disabled=true,g=>activity(g).activation.type="action",
        g=>activity(g).consumption.targets=[{type:"itemUses",value:"1"}],g=>g.system.activities={}]){
        const c=wear(change)
        assert.equal(hit(c,10),10,String(change))
        assert.equal(c.target.reactionAvailable,true)
    }
})
check("gloves do not stack with a monk or work against melee, spells or when no hand is available",()=>{
    const c=wear(undefined,[gear("longsword"),gear("shield")])
    assert.equal(hit(c,9),9)
    assert.equal(c.target.reactionAvailable,true)
    dropObject(c,c.target,c.target.srd.heldObjects.find(o=>o.sourceId==="longsword"))
    assert.equal(hit(c,9),2)
    c.target.reactionAvailable=true
    for(const tags of [["weaponAttack","melee"],["weaponAttack","ranged","spell"],["spell","ranged"]])
        assert.equal(hit(c,10,{type:"attack",tags}),10)
    c.target.abilityMods.dex=-4
    c.roller.die=()=>1
    assert.equal(hit(c,12),12)
    const d=setup([],[...monk(),gloves()])
    assert.ok(d.target.srd.wards?.snaring)
    assert.equal(hit(d,24),8)
    assert.equal(d.target.pools[key],4)
    d.target.reactionAvailable=true
    assert.equal(hit(d),0)
    assert.equal(d.target.pools[key],3)
})

check("a marked siege shot cannot be caught and aquatic exceptions follow thrown spears but not crossbow bolts",async()=>{
    const region={id:"lake",flags:{"rebreya-gen":{water:{depth:40,surface:10}}},shapes:[{type:"rectangle",x:600,y:0,width:1700,height:1400}]}
    for (const [name,siege,expected] of [["Guard",false,false],["Bandit",false,true],["Guard",true,null]]) {
        const c=verticalScene([],{x:9,enemy:monk(),regions:[region]})
        const other=await encounter(name,"Spear")
        const shot=other.actor.actions.find(a=>a.tags.includes("projectile"))
        if (siege) shot.attacks[0].tags.push("siegeProjectile")
        c.actor.position.x=6
        let water=null
        c.roller.d20Result=mode=>{
            water=mode.reasons.includes("Под водой")
            return {rolls:[10],value:10}
        }
        assert.equal(hit(c,1,shot),0)
        assert.equal(c.target.reactionAvailable,false)
        assert.equal(c.target.pools[key],siege ? 4 : 3)
        assert.equal(water,expected,name)
    }
})
