import assert from "node:assert/strict"
import {check,item,encounter} from "./magic-weapon-fixture.mjs"
import {main} from "./reaction-fixture.mjs"
import {prepare} from "./summon-fixture.mjs"
import {attach,effect} from "../../scripts/srd/core.mjs"

const keys="nine-lives-stealer-longsword nine-lives-stealer-greatsword nine-lives-stealer-rapier nine-lives-stealer-shortsword nine-lives-stealer-scimitar".split(" ")
const sword=keys[0]
const primary=i=>i.system.activities.dnd5eactivity000
const secondary=i=>Object.values(i.system.activities).find(a=>a.type==="save")

async function battle({key=sword,spent=8,hp=99,con=1,d20=20,change=()=>{}}={}) {
    const blade=await item(key)
    blade.system.uses.spent=spent
    change(blade)
    const before=structuredClone(blade)
    const c=encounter([blade])
    const {actor,a,roller,target}=c
    const pool="uses:"+blade.id
    assert.deepEqual(blade,before)
    target.currentHP=hp
    let saves=0
    roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
    roller.d20=()=>{saves++;return con}
    const strike=()=>c.cast(a)
    return {...c,blade,pool,strike,saves:()=>saves,remaining:()=>actor.pools[pool]}
}

check("five real blades never charge on a miss, normal hit or excluded foe and have no separate save action",async()=>{
    for(const key of keys) for(const [d20,kind] of [[1,"humanoid"],[14,"humanoid"],[20,"undead"],[20,"construct"]]) {
        const c=await battle({key,d20})
        c.target.creatureType=kind
        const {actor,a}=c
        assert.ok(actor.actions.every(x=>x.type!=="save"),key)
        assert.equal(a.attackBonus,7)
        assert.equal(c.remaining(),1)
        assert.ok(c.strike())
        assert.equal(c.saves(),0)
        assert.ok(!c.target.dead)
        assert.equal(c.remaining(),1)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(c.target.currentHP===99,d20===1)
    }
})

check("an exhausted weapon is still a +2 sword and an independently altered activation cost remains per use",async()=>{
    const empty=await battle({spent:9})
    assert.ok(empty.strike())
    assert.equal(empty.target.currentHP,89)
    assert.ok(!empty.target.dead)
    assert.equal(empty.saves(),0)
    assert.equal(empty.actor.resourcesUsed,0)
    const custom=await battle({spent:2,d20:1,change:g=>primary(g).consumption.targets[0].value="2"})
    assert.equal(custom.a.costs[0]?.cost,2)
    assert.ok(custom.strike())
    assert.equal(custom.remaining(),5)
    assert.equal(custom.actor.resourcesUsed,2)
    const extra=await battle({spent:0,change:g=>{
        const other=structuredClone(secondary(g))
        other._id="alternate"
        other.consumption.targets[0].value="3"
        g.system.activities.alternate=other
    }})
    const separate=extra.actor.actions.find(a=>a.id.endsWith("alternate"))
    assert.equal(separate?.costs[0].cost,3)
    assert.equal(extra.actor.actions.filter(a=>a.type==="save").length,1)
})

check("the trigger uses HP at the hit, then one save and exactly one charge only for its own kill",async()=>{
    for (const key of keys) for(const [hp,con,rolls,spent,dead] of [
        [100,1,0,0,false],[99,15,1,0,false],[99,14,1,1,true],[1,1,0,0,true]
    ]) {
        const c=await battle({key,hp,con})
        if (hp===99) c.target.tempHP=6
        assert.ok(c.strike())
        assert.equal(c.target.dead,dead,key+" "+hp+" "+con)
        assert.equal(c.actor.kills,+dead)
        assert.equal(c.saves(),rolls)
        assert.equal(c.remaining(),1-spent)
        assert.equal(c.actor.resourcesUsed,spent)
        assert.equal(c.actor.resourceUses[c.pool]||0,spent)
        if (dead) assert.equal(c.target.lifeState,"dead")
        if (!dead) assert.equal(c.target.currentHP,hp-(key.includes("greatsword")?16:10)+(hp===99?6:0))
    }
})

check("expanded and automatic crits work and prevented crits, inactive sources and disabled saves do not",async()=>{
    for(const [change,d20,crit] of [
        [c=>c.actor.srd.criticalThreshold=19,19,true],
        [c=>c.target.conditions.push({id:"paralyzed"}),16,true],
        [c=>c.target.srd={stopCritical:true},20,false],
        [c=>c.state.options.useCriticalHits=false,20,false]
    ]){
        const c=await battle({d20})
        change(c)
        assert.ok(c.strike())
        assert.equal(c.target.dead,crit)
        assert.equal(c.remaining(),+!crit)
        assert.equal(c.saves(),+crit)
    }
    for (const change of [g=>g.system.attuned=false,g=>g.system.identified=false,g=>g.system.magicAvailable=false,
         g=>secondary(g).disabled=true,g=>secondary(g).save.dc.formula="bad"]) {
        const c=await battle({change})
        assert.ok(c.strike())
        assert.ok(!c.target.dead)
        assert.equal(c.actor.resourcesUsed,0,change.toString())
        assert.equal(c.saves(),0)
    }
})

check("the blade follows actual save DC, Main source and holder, survives a second strike and stops concentration",async()=>{
    const c=await battle({con:15,change:g=>{main(g);secondary(g).save.dc.formula="16"}})
    c.target.concentration={id:"held"}
    assert.ok(c.strike())
    assert.ok(c.target.dead)
    assert.ok(!c.target.concentration)
    assert.equal(c.remaining(),0)
    const other=(await battle()).target
    other.id="next"
    c.state.combatants.push(other)
    c.sim.resolveAttackDamage(c.state,c.actor,other,c.a,c.roller,c.roundStats,{...c.a.attacks[0],opportunity:true})
    assert.equal(other.currentHP,89)
    assert.equal(c.remaining(),0)
    assert.equal(c.actor.resourcesUsed,1)
})

check("death ward and legendary resistance can prevent instant death without consuming a charge",async()=>{
    const c=await battle()
    attach({...c,actor:c.target,action:{srd:{key:"death-ward"}}},c.target)
    assert.ok(c.strike())
    assert.ok(!c.target.dead && !effect(c.target,"death-ward"))
    assert.equal(c.target.currentHP,89)
    assert.equal(c.remaining(),1)
    const b=await battle()
    b.target.srd={monster:{legendaryResistance:true}}
    b.target.pools["legendary-resistance"]=2
    assert.ok(b.strike())
    assert.ok(!b.target.dead)
    assert.equal(b.target.pools["legendary-resistance"],1)
    assert.equal(b.remaining(),1)
})

check("a live regenerator at zero is eligible and a slain summoned beast leaves the fight",async()=>{
    const c=await battle({hp:0})
    c.target.srdRegenerating={}
    c.target.srd={monster:{troll:true,regeneration:10}}
    c.hit(20)
    assert.ok(c.target.dead)
    assert.equal(c.remaining(),0)
    const summon=prepare("conjure-animals",{count:1,profile:"polar-bear"})
    assert.ok(summon.cast())
    const bear=summon.party()[0]
    const d=await battle()
    const {state,roller,roundStats,sim,target}=summon
    target.actions=[d.a]
    target.pools[d.pool]=1
    target.position={x:bear.position.x+2,y:bear.position.y}
    roller.d20Result=()=>({value:20,rolls:[20],mode:"normal"})
    roller.d20=()=>1
    roller.die=()=>1
    sim.resolveAttackDamage(state,target,bear,d.a,roller,roundStats,d.a.attacks[0])
    assert.equal(target.pools[d.pool],0)
    assert.ok(bear.dead && (bear.excluded || !bear.engaged || !state.combatants.includes(bear)))
})

check("the save against life theft is magical for resistance and the Avenger aura but the attack is unchanged",async()=>{
    for (const source of ["resistance","aura","disabled"]) {
        const c=await battle()
        if (source==="aura") {
            c.target.srd={holyAvengers:["held"]}
            c.state.auraSources=[c.target]
        } else c.target.srd={monster:{magicResistance:true}}
        if(source==="disabled") c.state.options.useAdvantage=false
        const modes=[]
        c.roller.d20=mode=>{modes.push(!!mode.advantage);return mode.advantage?17:1}
        assert.ok(c.strike())
        assert.deepEqual(modes,[source!=="disabled"])
        assert.equal(c.remaining(),source==="disabled"?0:1)
        assert.ok(!c.a.srd.magical && !c.a.tags.includes("spell") && !c.a.tags.includes("magicItem"))
    }
})
