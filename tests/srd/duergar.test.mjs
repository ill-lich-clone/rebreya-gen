import test,{before} from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {attach,detach,effect,counter} from "../../scripts/srd/core.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"

const check=existsSync(packDirectory)?test:test.skip
const id="iGBdQA3IuKsurcUy",pickId="CPYK1Z2mSHqxQQWl",spearId="BtZSR7u0sdDGP5LT"
let originals
before(async()=>{
    if (existsSync(packDirectory)) {
        const {monsters}=await readPacks(["monsters"])
        originals=monsters.filter(d=>d.system.identifier==="spy")
    }
})

function duel(change=()=>{},doc=originals.find(d=>d._id===id)) {
    const d=structuredClone(doc)
    d.id=d._id
    for(const i of d.items)i.id=i._id
    const pick=d.items.find(i=>i.id===pickId)
    change(d,pick,pick && Object.values(pick.system.activities)[0])
    const source=JSON.stringify(d)
    const actor=imported(d)
    assert.equal(JSON.stringify(d),source)
    const c=trial(actor)
    const skill=key=>actor.actions.find(a=>a.srd?.key===key)
    const melee=source=>actor.actions.find(a=>a.sourceId===source && a.tags.includes("melee"))
    const thrown=actor.actions.find(a=>a.sourceId===spearId && a.tags.includes("ranged"))
    c.target.AC=1
    c.roller.die=n=>n===20?14:1
    c.strike=(a=melee(pickId),critical=false)=>{
        const before=c.target.currentHP
        c.roller.die=n=>n===20?(critical?20:14):1
        assert.ok(c.sim.resolveAttackDamage(c.state,actor,c.target,a,c.roller,c.roundStats,a.attacks[0]))
        return before-c.target.currentHP
    }
    return Object.assign(c,{pick:melee(pickId),spear:melee(spearId),thrown,skill})
}

check("the installed duergar has a usable war pick and both javelin modes, unrelated to the other spy",()=>{
    assert.equal(originals.length,2)
    const c=duel()
    const stock=c.actor.pools["npc:thrown"]
    assert.ok(stock>=3 && stock<=8)
    for(const [a,die] of [[c.pick,8],[c.spear,6],[c.thrown,6]]) {
        assert.ok(a?.executable && !a.disabled)
        assert.equal(a.attackBonus,4)
        assert.ok(a.tags.includes("str") && !a.tags.includes("fixedDamage"))
        assert.equal(a.damageFormula.replaceAll(" ",""),"1d"+die+"+2")
        assert.equal(a.damageParts[0].type,"piercing")
        assert.equal(a.srd.duergarDie,die)
        assert.equal(c.strike(a),3)
    }
    assert.equal(c.pick.reach,5)
    assert.equal(c.thrown.range,120)
    assert.equal(c.thrown.srd.normalRange,30)
    assert.equal(c.thrown.srd.ammunition[0].key,"npc:thrown")
    assert.equal(c.actor.pools["npc:thrown"],stock-1)
    const spy=duel(undefined,originals.find(d=>d._id!==id)).actor
    assert.ok(spy.actions.every(a=>!a.srd?.duergarDie && !a.srd?.key?.startsWith("duergar")))
})

check("prepared original UUID normalizes doubled dice and applies Strength only once, retaining additional parts",()=>{
    for(const formula of ["1d8","2d8 + 2","(max(2, 1))d8 + 2","2d8 + 2 + 1d4"]) {
        const c=duel((d,i,a)=>{
            d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor."+id
            d.id="copy"
            d.name="Подземный житель"
            d.system.identifier="custom"
            d.flags={world:{"duergar-enlarge-dice":2}}
            i.name="Кирка"
            i.system.identifier="other"
            a.labels={damages:[{formula,type:"piercing"},{formula:"1d4",type:"fire"}]}
        })
        assert.equal(c.pick.srd?.duergarDie,8,formula)
        assert.equal(c.strike(),formula.endsWith("1d4")?5:4)
        assert.equal(c.pick.damageParts[1].type,"fire")
    }
    const strong=duel(d=>d.system.abilities.str.value=18)
    assert.equal(strong.strike(),5)
    const weak=duel(d=>d.system.abilities.str.value=8)
    assert.equal(weak.strike(),0)
})

check("foreign sources, altered dice, non-Strength attacks and edited activities never enable conditional dice",()=>{
    for (const change of [d=>d._stats.compendiumSource="Compendium.dnd5e.monsters.Actor.13K3XK2A3wwxVKLD",
        d=>d.system.source.rules="2024",(d,i)=>i.system.source.rules="2024",(d,i)=>i.id="edited",
        (d,i,a)=>a._id="other",(d,i,a)=>a.attack.ability="dex",(d,i,a)=>a.damage.includeBase=false,
        (d,i)=>i.system.damage.base.custom.formula="(max(@flags.world.test, 1))d8",
        (d,i)=>i.system.damage.base.custom.formula="(max(@flags.world.duergar-enlarge-dice, 1))d10",
        (d,i,a)=>a.labels={damages:[{formula:"1d10 + 3",type:"piercing"}]}]) {
        const actor=duel(change).actor
        assert.ok(!actor.actions.some(a=>a.srd?.duergarDie===8),String(change))
    }
})

const grow="duergar-enlarge",vanish="duergar-invisibility"
const ready=(c,key)=>c.sim.isActionAvailable(c.skill(key),c.state.options,c.actor)
const cast=(c,key)=>c.cast(c.skill(key))
function next(c) {
    c.actor.actionSlotsRemaining=1
    c.actor.turnActionSpent=false
    c.state.round++
    c.state.srdTurn++
    c.event(c,"start")
}

check("enlarging consumes the actual SR use, works ten turns, preserves other concentration, doubles only base dice",()=>{
    const c=duel((d,i,a)=>a.labels={damages:[{formula:"1d8+2",type:"piercing"},{formula:"1d4",type:"fire"}]})
    const {actor,state,target,sim}=c
    const large=c.skill(grow)
    assert.ok(large && ready(c,grow) && ready(c,vanish))
    assert.equal(large.actionSlot,"action")
    assert.equal(large.costs.length,1)
    const source=JSON.stringify(c.pick)
    actor.concentration={id:"other",actionName:"Other"}
    const size={...actor.size}
    target.position.x=5
    c.start()
    assert.ok(cast(c,grow))
    assert.ok(!ready(c,grow) && ready(c,vanish))
    assert.equal(actor.pools[large.costs[0].key],0)
    assert.equal(actor.concentration.id,"other")
    assert.equal(actor.size.width,2)
    assert.equal(actor.size.height,2)
    assert.equal(actor.depth,2)
    assert.equal(actor.srd.sizeRank,3)
    assert.ok(checkMode(c,actor,"str").advantage)
    assert.ok(!checkMode(c,actor,"dex").advantage)
    assert.ok(sim.saveRollMode(actor,"str",state).advantage)
    target.position.x=actor.position.x+2
    target.position.y=actor.position.y
    assert.equal(c.strike(),2+2+1)
    assert.equal(c.strike(c.pick,true),4+2+2)
    assert.equal(c.strike(c.spear),2+2)
    assert.equal(c.strike(c.thrown),2+2)
    const pair=sim.reactionAttack(state,actor,target)
    assert.ok(pair.action===c.pick)
    assert.equal(pair.attack.damageParts[0].formula.replaceAll(" ",""),"2d8+2")
    for(let n=1;n<=9;n++)next(c)
    assert.equal(actor.size.width,2)
    assert.equal(c.strike(),5)
    next(c)
    assert.deepEqual(actor.size,size)
    assert.equal(actor.srd.sizeRank,2)
    assert.ok(!checkMode(c,actor,"str").advantage)
    assert.ok(!sim.saveRollMode(actor,"str",state).advantage)
    assert.equal(c.strike(),4)
    assert.equal(JSON.stringify(c.pick),source)
    assert.ok(!ready(c,grow))
})

check("tight quarters keep the old footprint but not the old damage, no double-size recast or false effect",()=>{
    const c=duel()
    c.actor.srdTight=true
    assert.ok(cast(c,grow))
    assert.equal(c.actor.size.width,1)
    assert.equal(c.strike(),4)
    assert.equal(c.strike(c.pick,true),6)
    c.state.options.useAdvantage=false
    assert.ok(!checkMode(c,c.actor,"str").advantage)
    assert.ok(!c.sim.saveRollMode(c.actor,"str",c.state).advantage)
    const other=duel()
    const a=attach({...other,action:{id:"other",srd:{key:"enlarge-reduce"}}},other.actor,{key:"enlarge-reduce"})
    assert.equal(srdTargets({...other,action:other.skill(grow)}).length,0)
    assert.equal(cast(other,grow),false)
    assert.ok(ready(other,grow))
    assert.ok(effect(other.actor,"enlarge-reduce")===a)
    detach(other,a)
    assert.ok(cast(other,grow))
})

check("duergar invisibility uses its own pool and concentration for no more than one hour",()=>{
    for(const end of ["attack","miss","cast","grow","concentration","duration"]) {
        const c=duel(),{actor,state,target,sim}=c
        c.start()
        assert.ok(cast(c,vanish),end)
        const e=effect(actor,"invisibility")
        assert.equal(e.remaining,600)
        assert.ok(e.concentrationId && actor.concentration.id===e.concentrationId)
        assert.ok(!ready(c,vanish) && ready(c,grow))
        assert.ok(!state.world.canSee(target,actor))
        next(c)
        switch(end) {
            case "attack": c.strike();break
            case "miss":
                target.AC=99
                assert.equal(sim.resolveAttackDamage(state,actor,target,c.pick,c.roller,c.roundStats,c.pick.attacks[0]),false)
                assert.equal(target.currentHP,150)
                break
            case "cast": counter(c,{tags:["spell"],spellLevel:1});break
            case "grow": assert.ok(cast(c,grow));break
            case "concentration": sim.endConcentration(state,actor);break
            case "duration": e.remaining=1;next(c);break
        }
        assert.ok(!actor.concentration && !effect(actor,"invisibility"),end)
        assert.ok(state.world.canSee(target,actor),end)
        assert.equal(ready(c,grow),end!=="grow")
    }
})

check("spent, disabled, mismatched or cross-edition powers cannot be invoked for free",()=>{
    for(const [key,item] of [[grow,"gvmNtrdfZXCNiAY3"],[vanish,"lUm5wbaBhfO54dlB"]]) {
        for(const change of [i=>i.system.uses.spent=1,i=>i.system.source.rules="2024",
            i=>Object.values(i.system.activities)[0].disabled=true,i=>Object.values(i.system.activities)[0]._id="wrong",
            i=>i.id="wrong",i=>i.system.uses.max="",(i,d)=>d.system.source.rules="2024"]) {
            const c=duel(d=>change(d.items.find(i=>i.id===item),d))
            assert.ok(!c.skill(key) || !ready(c,key),key+" "+String(change))
        }
    }
})

check("AI spends a turn to enlarge for a sustained fight, finishes a near-defeated enemy and vanishes to close under threat",()=>{
    function choose({hp=100,own=26,x=3,left=5,see=false}={}) {
        const c=duel()
        c.target.position.x=x
        c.target.currentHP=hp
        c.actor.currentHP=own
        c.target.senses={truesight:see?120:0}
        c.state.options.maxRounds=left
        c.start()
        const a=c.sim.chooseAction(c.state,c.actor)
        return a?.srd?.key || a?.type
    }
    assert.equal(choose(),grow)
    assert.equal(choose({hp:3}),"attack")
    assert.equal(choose({own:3}),"attack")
    assert.equal(choose({left:1}),"attack")
    assert.equal(choose({own:5,x:10}),vanish)
    assert.equal(choose({own:5,x:10,see:true}),"attack")
})

check("Duergar Resilience applies to poison, spells, illusions, charms and paralysis, never every magical save",()=>{
    const c=duel()
    const {actor,sim,state,roller,target}=c
    const base={type:"save",name:"Check",damageType:"cold",damageFormula:"2",saveAbility:"con",saveDC:16}
    const mode=a=>sim.saveRollMode(actor,"con",state,{action:a})
    for(const [extra,protectedByTrait] of [
        [{damageType:"poison"},true],
        [{damageParts:[{type:"poison",formula:"1d8"}]},true],
        [{tags:["spell"]},true],
        [{srd:{school:"ill"}},true],
        [{srd:{control:"charmed"}},true],
        [{srd:{key:"hold-person"}},true],
        [{conditionPayload:{id:"charmed",supported:true}},true],
        [{conditionPayload:{id:"poisoned",supported:true}},true],
        [{conditionPayload:{id:"paralyzed",supported:true}},true],
        [{conditionPayload:{id:"prone",supported:true}},false],
        [{srd:{magical:true}},false],
        [{tags:["feature"]},false]]) {
        const a=new CombatActionModel({...base,...extra})
        assert.equal(!!mode(a).advantage,protectedByTrait,JSON.stringify(extra))
        const rolls=[]
        roller.d20Result=opts=>{rolls.push(opts);return {value:17,rolls:[17],mode:"normal"}}
        sim.resolveSaveDamage(state,target,actor,a,roller,c.roundStats)
        assert.equal(!!rolls[0]?.advantage,protectedByTrait,JSON.stringify(extra))
        state.options.useAdvantage=false
        assert.equal(!!mode(a).advantage,false)
        state.options.useAdvantage=true
    }
    const repeat={id:"paralyzed",sourceCombatantId:target.id,sourceActionId:"fangs",endSave:{ability:"con",dc:13}}
    target.actions=[new CombatActionModel({id:"fangs",type:"attack",damageFormula:"2",damageType:"piercing"})]
    const rolls=[]
    roller.d20Result=opts=>{rolls.push(opts);return {value:17,rolls:[17],mode:"normal"}}
    sim.endConditionSave(state,actor,repeat,roller)
    assert.ok(rolls[0]?.advantage)
    assert.ok(actor.resistances.includes("poison"))
    actor.currentHP=actor.maxHP
    c.hit(8,"poison")
    assert.equal(actor.currentHP,actor.maxHP-4)
})

check("the resistance follows exact source and influences opponents' expected damage",()=>{
    const changeKey=(d,fn)=>fn(d.items.find(i=>i.id==="7ePnUuyCcRkB5GHo"))
    const c=duel(d=>changeKey(d,i=>{i.name="Устойчивость";i.system.identifier="changed"}))
    const {actor,target,sim,state}=c
    assert.ok(actor.srd.monster.duergarResilience)
    for (const fn of [i=>i.id="wrong",i=>i.system.source.rules="2024"]) {
        const other=duel(d=>changeKey(d,fn))
        assert.ok(!other.actor.srd?.monster?.duergarResilience)
    }
    actor.saveBonuses.con=0
    const attack=(name,tags,damage)=>new CombatActionModel({name,type:"save",damageFormula:damage,damageType:"cold",
        tags,saveAbility:"con",saveDC:11,range:60})
    const spell=attack("Spell",["spell"],"12")
    const breath=attack("Breath",["feature"],"9")
    target.actions=[spell,breath]
    assert.ok(sim.chooseAction(state,target)===breath)
    state.options.useAdvantage=false
    assert.ok(sim.chooseAction(state,target)===spell)
})
