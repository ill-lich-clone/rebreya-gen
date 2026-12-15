import test from "node:test"
import assert from "node:assert/strict"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {setup,fighter} from "./duel.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"

const talent=(ctx,...keys)=>{
    for (const key of keys) ctx.actor.srd.features[key]=true
    return ctx
}
const strike={id:"swing",type:"attack",tags:["melee","weaponAttack"],damageType:"slashing",damageFormula:"2d6 + 4"}

test("Lucky rerolls exactly one natural 1 in a check, save or attack, never ordinary dice",()=>{
    const ctx=talent(setup([]),"lucky")
    const {actor,target,state}=ctx
    for (const useAdvantage of [true,false]) {
        state.options.useAdvantage=useAdvantage
        for(const what of ["attackMode","saveMode","check"]) {
            const mode=what==="check"?checkMode(ctx,actor,"dex"):{}
            if (what!=="check") srdEvent(ctx,what,{target,action:strike,mode,ability:"death"})
            const dice=new DiceRoller()
            let rolls
            dice.die=sides=>{assert.equal(sides,20);assert.ok(rolls.length);return rolls.shift()}
            rolls=[1,17]
            assert.equal(dice.d20(mode),17,what)
            rolls=[1,1,19]
            assert.equal(dice.d20(mode),1)
            assert.deepEqual(rolls,[19])
            rolls=[3,1,17]
            assert.equal(dice.d20Result({...mode,disadvantage:true}).value,3)
            rolls=[1,1,13,19]
            assert.equal(dice.d20Result({...mode,advantage:true}).value,13)
            assert.deepEqual(rolls,[19])
            rolls=[1,17]
            assert.equal(dice.d20(),1)
            assert.equal(dice.roll("1d20"),17)
        }
    }
})

test("gnome, dwarf, halfling and elf advantages distinguish the actual hazard and save",()=>{
    for(const [name,ability,action,expected] of [
        ["gnome-cunning","wis",{tags:["spell"]},true],
        ["gnome-cunning","int",{tags:["magicItem"]},true],
        ["gnome-cunning","cha",{tags:["spell"]},true],
        ["gnome-cunning","dex",{tags:["spell"]},false],
        ["gnome-cunning","wis",{tags:["attack"]},false],
        ["brave","wis",{srd:{key:"fear"}},true],
        ["brave","wis",{conditionPayload:{id:"frightened"}},true],
        ["brave","wis",{conditionPayload:{id:"charmed"}},false],
        ["fey-ancestry","wis",{conditionPayload:{id:"charmed"}},true],
        ["dwarven-resilience","con",{damageType:"poison"},true],
        ["dwarven-resilience","con",{conditionPayload:{id:"poisoned"}},true],
        ["dwarven-resilience","con",{damageType:"acid"},false]
    ]) {
        const ctx=talent(setup([]),name)
        for(const enabled of [true,false]) {
            const mode={}
            ctx.state.options.useAdvantage=enabled
            srdEvent(ctx,"saveMode",{mode,ability,action})
            assert.equal(!!mode.advantage,enabled && expected,name+" "+JSON.stringify(action))
        }
    }
})
test("Savage Attacks adds exactly one melee weapon die alongside Brutal Critical",()=>{
    const ctx=talent(setup([]),"savage-attacks")
    const {actor,target}=ctx
    let count=0
    ctx.roller.die=s=>{assert.equal(s,6);count++;return 4}
    const dice=(action,critical=true)=>{
        count=0
        const parts=srdEvent(ctx,"attack",{action,critical,target})
        assert.equal(parts.reduce((sum,p)=>sum+Number(p.formula),0),4*count)
        return count
    }
    assert.equal(dice(strike),1)
    assert.equal(dice(strike,false),0)
    assert.equal(dice({...strike,tags:["weaponAttack","ranged"]}),0)
    assert.equal(dice({...strike,tags:["melee","spell"]}),0)
    talent(ctx,"brutal-critical")
    actor.srd.classes.barbarian=13
    assert.equal(dice(strike),3)
})

function trait(id,fields={}) {
    return {id,type:"feat",name:"Своё название",system:{identifier:"unrelated",...fields},
        _stats:{compendiumSource:"Compendium.dnd5e.races.Item."+id}}
}
test("only exact 2014 race features provide bonuses, including resistance on imported standalone features",()=>{
    const dwarf=trait("ufysTkqet2Ctmtyi")
    const tiefling=trait("q71Pe1F8RRtEJt8Q")
    const {actor}=setup([dwarf,tiefling,trait("unknown",{identifier:"lucky"})])
    assert.ok(actor.srd.features["dwarven-resilience"])
    assert.ok(actor.srd.features["hellish-resistance"])
    assert.ok(!actor.srd.features.lucky)
    assert.deepEqual([...actor.resistances].sort(),["fire","poison"])
})
test("Relentless Endurance spends the owned pool once at zero and cannot be cast as healing",()=>{
    const id="97c8i9Z28thvZuA8"
    for (const [spent,hit,saved] of [[0,10,true],[0,14,true],[0,133,true],[0,134,false],[1,14,false],[0,13,true]]) {
        const item=trait(id,{uses:{max:1,spent}})
        const {actor,target,sim,state,roundStats,roller}=setup([item])
        actor.currentHP=10
        actor.tempHP=4
        state.options.useDeathSaves=hit!==134
        const key="uses:"+id
        assert.ok(actor.srd.features["relentless-endurance"])
        assert.equal(actor.pools[key],1-spent)
        const hitBy=n=>sim.applyDamage(state,target,actor,strike,n,roundStats,{roller})
        hitBy(hit)
        const triggers=saved && hit>=14
        assert.equal(actor.currentHP,triggers ? 1 : Math.max(0,14-hit))
        assert.equal(actor.resourcesUsed,Number(triggers))
        assert.equal(actor.pools[key],1-spent-Number(triggers))
        if (triggers) {
            assert.equal(actor.fellToZero,false)
            assert.equal(actor.lifeState,"active")
            hitBy(2)
            assert.equal(actor.currentHP,0)
            assert.equal(actor.resourcesUsed,1)
        }
        assert.equal(item.system.uses.spent,spent)
    }
})

function screen() {
    const blocker=fighter("large","party",[],{position:{x:3,y:2,elevation:0,levelId:"base"}})
    blocker.srd.sizeRank=2
    const c=talent(verticalScene([],{extra:[blocker],x:6}),"naturally-stealthy")
    c.actor.srd.sizeRank=1
    c.actor.stealth=15
    c.actor.actionSlotsRemaining=1
    c.target.passivePerception=12
    return {...c,blocker}
}
test("lightfoot hiding uses an action and a larger creature, with sight evaluated from each observer",()=>{
    const {actor,target,blocker,sim,state,roller,roundStats}=screen()
    const w=state.world
    assert.ok(w.canSee(target,actor))
    assert.equal(sim.tryHide(state,actor,roller),false)
    assert.ok(sim.fallbackAction(state,actor,roller,roundStats))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(actor.sneaking)
    assert.ok(!actor.bonusSpent)
    assert.equal(w.canSee(target,actor),false)
    assert.ok(!w.canSense(target,actor))
    assert.ok(w.canSee({...target,id:"flank",position:{...target.position,x:1,y:6}},actor))
    assert.ok(w.canSee({...target,senses:{blindsight:60}},actor))
    assert.equal(w.canSee(target,actor),false,"a hypothetical view cannot reveal a token")
    blocker.position.y=3
    assert.ok(w.canSee(target,actor))
    blocker.position.y=2
    assert.ok(w.canSee(target,actor),"returning cover cannot automatically hide a spotted token")
    assert.equal(actor.sneaking,false)
})
test("dead, small, isolated or absent screens do not enable hiding, and an unsuccessful check still costs the action",()=>{
    for (const patch of [{dead:true},{srd:{sizeRank:1}},{srdIsolated:true},{position:{x:3,y:8,levelId:"base"}}]) {
        const {sim,actor,blocker,state,roller}=screen()
        Object.assign(blocker,patch)
        assert.equal(sim.tryHide(state,actor,roller,true),false)
        assert.equal(actor.actionSlotsRemaining,1)
    }
    const {sim,actor,target,state,roller,roundStats}=screen()
    target.passivePerception=30
    sim.fallbackAction(state,actor,roller,roundStats)
    assert.ok(!actor.sneaking && !actor.actionUses.Dodge)
    assert.equal(actor.actionSlotsRemaining,0)
})
test("a lightfoot rogue can use Cunning Action and gains unseen advantage for the first shot only",()=>{
    const ctx=talent(screen(),"cunning-action")
    const {actor,target,sim,state,roller,roundStats}=ctx
    assert.ok(sim.tryHide(state,actor,roller))
    assert.ok(actor.bonusSpent)
    assert.equal(actor.actionSlotsRemaining,1)
    const shot=attack()
    actor.actions=[shot]
    let advantage
    roller.d20Result=mode=>{advantage=mode.advantage;return {value:2,rolls:[2],mode:"normal"}}
    assert.ok(sim.resolveTurnAction(state,actor,shot,roller,roundStats))
    assert.ok(advantage)
    assert.equal(actor.sneaking,false)
    assert.ok(state.world.canSee(target,actor))
})

test("a tiefling does not retaliate against a teammate's accidental damage",()=>{
    const ctx=setup(["hellish-rebuke"])
    const {actor,target,sim,state,roller,roundStats}=ctx
    actor.reactionAvailable=true
    target.team=actor.team
    const slots=structuredClone(actor.spellSlots)
    const hit=()=>sim.applyDamage(state,target,actor,{type:"save",name:"blast",tags:["spell"]},2,roundStats,{roller})
    hit()
    assert.equal(actor.currentHP,actor.maxHP-2)
    assert.equal(target.currentHP,target.maxHP)
    assert.equal(actor.reactionAvailable,true)
    assert.deepEqual(actor.spellSlots,slots)
    target.team="enemy"
    hit()
    assert.ok(target.currentHP<target.maxHP)
    assert.equal(actor.reactionAvailable,false)
})
