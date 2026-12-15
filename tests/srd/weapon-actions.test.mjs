import assert from "node:assert/strict"
import {check,held} from "./cast-weapon-fixture.mjs"
import {item} from "./magic-weapon-fixture.mjs"
import {opponent} from "../../tools/combat-origin-context.mjs"
import {effect,detach} from "../../scripts/srd/core.mjs"
import {recoverObject} from "../../scripts/srd/objects.mjs"
import {suppress} from "./mobility-fixture.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"

const javelin="javelin-of-lightning",mace="mace-of-terror",hammer="hammer-of-thunderbolts"
const status=(t,key)=>t.conditions.some(c=>c.id===key)
async function setup(key,{x=6,equip=true,viaMain=true,belt="belt-of-hill-giant-strength",patch,change}={}) {
    const extras=key===hammer && equip ? [await item(belt),await item("gauntlets-of-ogre-power")] : []
    const c=await held(key,{owner:"fighter",extras,viaMain,patch,change})
    const {target,actor,actions,roller,state}=c
    const power=actions.find(a=>a.srd?.specialThrow || a.srd?.key===mace)
    const ordinary=actions.find(a=>a.tags.includes("ranged") && !a.srd?.specialThrow)
    target.position.x=x
    roller.die=()=>3
    const d20=value=>{roller.d20Result=mode=>{c.mode=mode;return {value,rolls:[value],mode:"normal"}}}
    d20(14)
    roller.d20=()=>8
    const add=(id,dx,dy=2,team="enemy")=>{
        const second=opponent(id,dx,dy)
        second.team=team
        second.engaged=true
        second.reactionAvailable=true
        state.combatants.push(second)
        return second
    }
    const next=()=>{
        state.srdTurn++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
    }
    return Object.assign(c,{power,ordinary,d20,add,next,stock:"quantity:"+c.doc.id})
}

check("all three cards preserve their ordinary five foot melee attack with zero charges and no independent save",async()=>{
    for (const [key,expected] of [[mace,5],[javelin,5],[hammer,14]]) {
        const c=await setup(key,{x:3,change:i=>i.system.uses.spent=Number(i.system.uses.max)})
        assert.ok(c.attack && c.power,key)
        assert.ok(c.actions.every(a=>a.type!=="save" && a.type!=="damage"))
        assert.equal(c.attack.range,5,key)
        assert.equal(c.attack.reach,5)
        assert.equal(c.attack.costs.length,0)
        assert.ok(!c.sim.isActionAvailable(c.power,c.state.options,c.actor))
        assert.ok(c.cast(c.attack))
        assert.equal(150-c.target.currentHP,expected)
        assert.equal(c.actor.resourcesUsed,0)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("Javelin spends one charge and lands even on a miss while lightning hits intervening creatures only",async()=>{
    const c=await setup(javelin,{x:10})
    const f=c.add("friend",5,2,"party"),p=c.add("pass",7,2,"party")
    const side=c.add("outside",6,3,"party"),past=c.add("past",11,2,"party"),high=c.add("above",8,2,"party")
    high.position.elevation=15
    p.saveBonuses.dex=5
    assert.ok(c.power)
    assert.equal(c.power.range,120)
    assert.ok(!c.power.isAoE)
    c.d20(1)
    assert.ok(c.cast(c.power))
    assert.equal(c.actor.currentHP,90)
    assert.equal(c.target.currentHP,150)
    assert.equal(f.currentHP,138)
    assert.equal(p.currentHP,144)
    for (const t of [side,past,high]) assert.equal(t.currentHP,150,t.id)
    assert.equal(c.actor.pools[c.pool],0)
    assert.equal(c.actor.pools[c.stock],0)
    assert.equal(c.actor.resourcesUsed,2)
    assert.equal(c.state.srdObjects.length,1)
    assert.ok(c.actor.srdDropped.has(c.doc.id))
    c.actor.position={...c.target.position,x:9}
    c.next()
    recoverObject(c)
    assert.equal(c.actor.pools[c.stock],1)
    assert.equal(c.actor.pools[c.pool],0)
    assert.ok(c.sim.isActionAvailable(c.ordinary,c.state.options,c.actor))
    assert.ok(!c.sim.isActionAvailable(c.power,c.state.options,c.actor))
    assert.equal(c.ordinary.range,120)
    assert.equal(c.ordinary.srd.normalRange,30)
    c.d20(17)
    c.cast(c.attack)
    assert.equal(c.target.currentHP,145)
})

check("the powered throw uses Strength and the target takes normal plus lightning damage with no Dexterity save",async()=>{
    const c=await setup(javelin,{x:24,change:(i,h)=>{h.system.abilities.dex={mod:-2,value:6}}})
    let rolls=0
    c.roller.d20=()=>{rolls++;return 20}
    assert.ok(c.power)
    assert.equal(c.power.attackBonus,5)
    assert.equal(c.power.srd.normalRange,120)
    assert.ok(c.cast(c.power))
    assert.equal(c.target.currentHP,133)
    assert.equal(rolls,0)
    assert.ok(!c.mode.disadvantage)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.pools[c.pool],0)
})

check("silence and total cover prohibit a powered throw, leaving charge and ammunition untouched",async()=>{
    for (const mode of ["silence","wall","field"]) {
        const c=await setup(javelin)
        assert.ok(c.power)
        const world=c.start()
        if (mode==="silence") c.actor.srdSilenced=true
        if (mode==="wall") world.lineOfEffect=()=>false
        if (mode==="field") {c.target.position.x=4;suppress(c)}
        assert.ok(!c.cast(c.power),mode)
        assert.equal(c.actor.pools[c.pool],1)
        assert.equal(c.actor.pools[c.stock],1)
        assert.ok(c.sim.isActionAvailable(c.ordinary,c.state.options,c.actor))
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})

check("the AI picks a safe line, declines a shot through a cluster of allies and never recasts a spent charge",async()=>{
    for (const unsafe of [true,false]) {
        const c=await setup(javelin,{x:8})
        if (unsafe) for(let x=3;x<7;x++) c.add("ally"+x,x,2,"party")
        assert.ok(c.power)
        const chosen=c.sim.chooseAction(c.state,c.actor)
        assert.equal(chosen===c.power,!unsafe)
        if (!unsafe) {
            assert.ok(c.cast(chosen))
            assert.ok(!c.sim.isActionAvailable(c.power,c.state.options,c.actor))
        }
    }
})

check("the fear wave selects eligible enemies only and respects a successful save, 30 feet, walls, and immunity",async()=>{
    const c=await setup(mace)
    const ally=c.add("ally",2,3,"party"),far=c.add("far",9),edge=c.add("edge",8)
    const saved=c.add("saved",7),immune=c.add("immune",5),blocked=c.add("wall",4)
    saved.saveBonuses.wis=7
    immune.conditionImmunities=["frightened"]
    const world=c.start()
    const line=world.lineOfEffect
    world.lineOfEffect=(a,b,...rest)=>b!==blocked && line(a,b,...rest)
    assert.ok(c.power)
    assert.ok(c.cast(c.power))
    assert.equal(c.actor.pools[c.pool],2)
    assert.equal(c.actor.actionSlotsRemaining,0)
    for(const t of [ally,far,immune,blocked,saved]) assert.ok(!status(t,"frightened"),t.id)
    for(const t of [edge,c.target]) {
        assert.ok(status(t,"frightened"),t.id)
        assert.ok(!t.reactionAvailable)
        assert.equal(t.currentHP,150)
    }
    assert.ok(!c.cast(c.power))
    assert.equal(c.actor.pools[c.pool],2)
})

check("the terror victim must retreat and repeat its Wisdom save at end, a blocked victim Dodges",async()=>{
    for (const trapped of [false,true]) {
        const c=await setup(mace,{x:5})
        const {actor,target:t,sim,state,power}=c
        assert.ok(power && c.cast(power))
        const before=sim.distance(state,actor,t)
        if (trapped) {
            t.speed=0
            t.baseSpeed=0
            t.movement.walk=0
        }
        c.roller.d20=()=>15
        sim.runTurn(state,t,c.roller,c.roundStats)
        assert.ok(!status(t,"frightened"))
        if (!trapped) {
            assert.ok(sim.distance(state,actor,t)>before)
            assert.equal(t.actionUses.Dash,1)
        } else assert.ok(t.dodging || t.activeEffects.some(a=>a.kind==="dodge") || t.actionUses.Dodge)
    }
})

check("no terror use without a legal target or attunement and fear expires after ten failed saves",async()=>{
    const off=await setup(mace,{patch:{attuned:false}})
    assert.ok(!off.power)
    const c=await setup(mace,{x:9})
    assert.ok(c.power)
    assert.deepEqual(srdTargets({...c,action:c.power}),[])
    assert.ok(!c.cast(c.power))
    assert.equal(c.actor.pools[c.pool],3)
    c.target.position.x=6
    assert.ok(c.cast(c.power))
    for(let i=1;i<=10;i++) {
        c.event({...c,actor:c.target},"start")
        c.event({...c,actor:c.target},"end")
        assert.equal(status(c.target,"frightened"),i<10)
    }
})

check("Thunderbolts requires the belt and gauntlets for +4 Strength, with a ceiling of 30, not for its own +1",async()=>{
    for (const [opts,str] of [[{equip:false},14],[{patch:{attuned:false}},21],
        [{change:(_,h)=>h.items[2].system.equipped=false},21],[{},25],[{belt:"belt-of-storm-giant-strength"},30]]) {
        const c=await setup(hammer,{...opts,x:3})
        const mod=Math.floor((str-10)/2)
        assert.equal(c.actor.srd.strength,str)
        assert.equal(c.actor.abilityMods.str,mod)
        assert.equal(!!c.power,str>=25)
        assert.equal(c.attack.attackBonus,mod+4)
        c.target.creatureType="giant"
        c.d20(20)
        c.cast(c.attack)
        assert.equal(c.target.dead,str>=25)
        assert.equal(c.actor.pools[c.pool],5)
    }
})

check("a thrown hammer charges on a miss too, stuns every nearby creature only on a hit and lands at its target",async()=>{
    for (const roll of [1,14]) {
        const c=await setup(hammer,{x:7})
        const ally=c.add("ally",6,3,"party"),edge=c.add("edge",13,2,"party"),far=c.add("far",14,2,"party")
        const saved=c.add("saved",7,3,"party")
        saved.saveBonuses.con=9
        assert.ok(c.power)
        assert.equal(c.power.range,60)
        assert.equal(c.power.srd.normalRange,20)
        assert.equal(c.power.attackBonus,11)
        c.d20(roll)
        const sounds=[]
        const sound=c.sim.spellSound.bind(c.sim)
        c.sim.spellSound=(...args)=>{sounds.push(args[4]);return sound(...args)}
        assert.ok(c.cast(c.power))
        assert.ok(c.mode.disadvantage)
        assert.equal(c.actor.pools[c.pool],4)
        assert.equal(c.actor.pools[c.stock],0)
        assert.equal(c.actor.srd.strength,21)
        assert.equal(c.actor.abilityMods.str,5)
        assert.equal(c.target.currentHP,roll===1?150:136)
        assert.equal(sounds.filter(n=>n===300).length,Number(roll!==1))
        for (const t of [ally,edge,c.actor,c.target]) assert.equal(status(t,"stunned"),roll!==1,t.id)
        for (const t of [saved,far]) assert.ok(!status(t,"stunned"))
        assert.equal(c.state.srdObjects.length,1)
        c.event(c,"end")
        assert.equal(status(c.target,"stunned"),roll!==1)
        c.event(c,"start")
        assert.equal(status(c.target,"stunned"),roll!==1)
        c.event(c,"end")
        assert.ok(!status(c.target,"stunned"))
        c.actor.position={...c.target.position,x:6}
        c.next()
        recoverObject(c)
        assert.equal(c.actor.srd.strength,25)
        assert.equal(c.actor.pools[c.stock],1)
        assert.equal(c.actor.pools[c.pool],4)
        assert.equal(c.actor.actions.find(a=>a.id===c.attack.id).attackBonus,11)
    }
})

check("sources outside a field cannot spend a wave or magical throw against a suppressed target",async()=>{
    for (const key of [mace,javelin,hammer]) for (const scene of [false,true]) {
        const c=await setup(key,{x:6})
        if (scene) c.start()
        suppress(c)
        assert.ok(!c.cast(c.power),key)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.pools[c.pool],key===mace?3:key===hammer?5:1)
        assert.ok(c.sim.isActionAvailable(c.attack,c.state.options,c.actor))
    }
})

check("a unique NPC javelin takes one common projectile and has to be picked up between throws",async()=>{
    for (const charged of [true,false]) {
        const c=await setup(javelin,{change:(i,h)=>{h.type="npc"}})
        const stock=c.ordinary.srd.ammunition[0]
        assert.equal(stock.stock,"thrown")
        c.actor.pools[stock.key]=3
        assert.ok(c.cast(charged?c.power:c.ordinary))
        assert.equal(c.actor.pools[stock.key],2)
        assert.equal(c.actor.pools[c.pool],charged?0:1)
        c.next()
        assert.ok(c.actor.srdDropped?.has(c.doc.id))
        assert.ok(!c.sim.isActionAvailable(c.ordinary,c.state.options,c.actor))
        assert.ok(!c.sim.isActionAvailable(c.power,c.state.options,c.actor))
        assert.equal(c.state.srdObjects.length,1)
        c.actor.position={...c.target.position,x:5}
        recoverObject(c)
        assert.equal(c.actor.pools[stock.key],3)
        assert.ok(c.cast(charged?c.ordinary:c.power))
        assert.equal(c.actor.pools[stock.key],2)
        assert.equal(c.actor.pools[c.pool],0)
    }
})

check("a mismatched price blocks only the original linked save, keeping authored activities and costs",async()=>{
    const c=await setup(javelin,{change:i=>{
        const acts=i.system.activities
        const save=Object.values(acts).find(a=>a.type==="save")
        save.consumption.targets[0].value="2"
        const custom=structuredClone(save)
        custom._id="ownMagicSave0001"
        custom.name="My Save"
        acts[custom._id]=custom
    }})
    assert.ok(c.attack && c.ordinary && !c.power)
    const saves=c.actions.filter(a=>a.type==="save")
    assert.equal(saves.length,1)
    assert.equal(saves[0].costs[0].cost,2)
    assert.ok(c.actor.srd.coverage.some(r=>r.status==="partial" && r.name===c.doc.name))
    assert.equal(JSON.stringify(c.hero),c.source)
})

check("an intercepted bolt loses its lightning damage if the new recipient is in an antimagic field",async()=>{
    const c=await setup(javelin,{x:6})
    const {weaponStrike}=await import("../../scripts/srd/magic-weapons.mjs")
    const part=c.power.attacks[0]
    suppress(c)
    const redirected=weaponStrike(c.state,c.actor,c.power,part,c.target)
    assert.deepEqual(redirected.damageParts.map(p=>p.type),["piercing"])
    assert.equal(redirected.damageParts[0].magical,false)
    assert.equal(part.damageParts.length,2)
})
