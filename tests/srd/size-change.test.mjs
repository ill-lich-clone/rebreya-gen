import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter,setup} from "./duel.mjs"
import {attach,effect,detach} from "../../scripts/srd/core.mjs"
import {resize,transform} from "../../scripts/srd/forms.mjs"
import {srdEvent,srdTargets,srdActionScore} from "../../scripts/srd/effects.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {canLevitate} from "../../scripts/srd/levitation.mjs"
import {dropObject} from "../../scripts/srd/objects.mjs"

const key="enlarge-reduce"
const wall=x=>({id:"wall"+x,c:[x*100,0,x*100,1400],move:20,sight:20})
function trial(scene={}) {
    const c=verticalScene([key],{x:5,...scene})
    const {sim,state,actor,target,action,roller,roundStats}=c
    actor.actionSlotsRemaining=1
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    return {...c,cast}
}
function change(c,target=c.actor,reduced=false) {
    const entry=attach(c,target,{key})
    resize(c,entry,reduced)
    return entry
}

test("a body grows into free cells on the opposite side and never shifts back after moving",()=>{
    for(const moved of [false,true]) {
        const c=trial({x:2}),a=c.actor,old=a.position
        a.srd.weight=160
        assert.ok(canLevitate(c.state,a))
        const e=change(c)
        assert.equal(a.size.width,2)
        assert.equal(a.position.x,0)
        assert.equal(a.depth,2)
        assert.equal(a.srd.sizeRank,3)
        assert.equal(a.srd.weight,1280)
        assert.equal(canLevitate(c.state,a),false)
        if (moved) a.position={...a.position,y:6}
        detach(c,e)
        assert.equal(a.srd.weight,160)
        assert.equal(a.size.width,1)
        assert.equal(a.depth,1)
        assert.deepEqual(a.position,moved?{...old,x:0,y:6}:old)
    }
})
test("walls and ceilings prevent expansion but not the weapon and Strength benefits",()=>{
    for(const scene of [{ceiling:5},{walls:[wall(1),wall(2)]}]) {
        const c=trial(scene),a=c.actor,old={...a.position}
        const e=change(c)
        assert.equal(a.size.width,1)
        assert.equal(a.depth,1)
        assert.deepEqual(a.position,old)
        const mode={}
        srdEvent(c,"saveMode",{action:c.action,ability:"str",mode})
        assert.equal(mode.advantage,true)
        assert.equal(srdEvent({...c,action:attack(5)},"attack",{action:attack(5),target:c.target})[0].formula,"1d4")
        detach(c,e)
    }
})
test("a reduced body has one eighth the weight and expands only when space returns",()=>{
    const c=trial({walls:[wall(6),wall(7)],x:10})
    const a=c.actor
    a.weight=640
    a.size={width:2,height:2}
    a.depth=2
    a.srd.sizeRank=3
    const e=change(c,a,true)
    assert.equal(a.weight,80)
    assert.equal(a.srd.sizeRank,2)
    assert.equal(a.depth,1)
    assert.ok(canLevitate(c.state,a))
    a.position={...a.position,x:6,y:6}
    detach(c,e)
    assert.equal(a.weight,640)
    assert.equal(a.size.width,1)
    assert.ok(a.srdTight)
    a.position={...a.position,y:14}
    c.sim.moved(c.state,a,c.roller,c.roundStats,5)
    assert.equal(a.size.width,1)
    a.position={...a.position,x:9,y:8}
    c.sim.moved(c.state,a,c.roller,c.roundStats,5)
    assert.equal(a.size.width,2)
    assert.equal(a.depth,2)
    assert.ok(!a.srdTight)
})
test("a change during, before or after a shape restores the right base, rank and volume",()=>{
    for(const before of [true,false]) for(const first of [true,false]){
        const c=trial({x:10}),a=c.actor
        a.srd.weight=155
        a.srd.classes.druid=8
        const old=a.srd
        let e=before && change(c)
        const shape={...c,key:"wild-shape",action:new CombatActionModel({id:"wild",name:"wild",type:"srd",srd:{key:"wild-shape",formProfile:"brown-bear"}})}
        assert.ok(transform(shape,a))
        const form=a.srdForm
        if(!before)e=change(c)
        assert.equal(a.size.width,3)
        assert.equal(a.srd.sizeRank,4)
        detach(c,first?form:e)
        assert.equal(a.size.width,2)
        assert.equal(a.srd.sizeRank,3)
        if (first) assert.equal(a.srd.weight,1240)
        detach(c,first?e:form)
        assert.ok(old===a.srd)
        assert.equal(a.size.width,1)
        assert.equal(a.depth,1)
        assert.equal(a.srd.sizeRank,undefined)
        assert.equal(a.srd.weight,155)
    }
})
test("only weapon hits gain damage, the die doubles on a critical, a reduced hit cannot drop below one",()=>{
    for(const [tags,reduced,critical,expected] of [
        [["weaponAttack","melee"],false,false,13],[["weaponAttack","melee","natural"],false,true,16],
        [["weaponAttack","melee","unarmed"],false,false,10],[["spell","ranged"],false,false,10],
        [["weaponAttack","melee"],true,false,1], [["weaponAttack","melee","unarmed"],true,false,2]
    ]) {
        const c=trial({x:3})
        change(c,c.actor,reduced)
        const action=new CombatActionModel({id:"hit",name:"attack",type:"attack",range:30,attackBonus:25,
            damageType:"piercing",damageFormula:reduced?"2":"10",tags})
        const before=c.target.currentHP
        let first=critical
        const roller=new DiceRoller(()=>{
            if(!first)return .5
            first=false
            return .99
        })
        c.sim.resolveAttackDamage(c.state,c.actor,c.target,action,roller,c.roundStats,action.attacks[0])
        assert.equal(before-c.target.currentHP,expected,tags.join("/"))
    }
})
test("growth does not enlarge a dropped weapon or add a second die to poison",()=>{
    const c=trial({x:3})
    const i={name:"axe",sourceId:"axe",weight:3}
    const action=new CombatActionModel({id:"hit",name:"hit",type:"attack",sourceId:"axe",tags:["melee","weaponAttack"],
        damageParts:[{type:"piercing",formula:"5"},{type:"poison",formula:"4"}]})
    c.actor.srd.heldObjects=[i]
    c.actor.actions.push(action)
    change(c)
    const parts=srdEvent({...c,action},"attack",{action,attackPart:action.attacks[0],target:c.target})
    assert.deepEqual(parts,[{formula:"1d4",type:"piercing"}])
    const item=dropObject(c,c.actor,i)
    assert.equal(item.weight,3)
    assert.deepEqual(item.actions[0].damageParts.map(p=>p.formula),["5","4"])
})

function strikes(n=1) {
    return new CombatActionModel({id:"bow",name:"bow",type:"attack",attackCount:n,range:60,attackBonus:4,
        tags:["ranged","weaponAttack"],damageType:"piercing",damageFormula:"1d6"})
}

test("automatic targeting ranks the usable weapon sequence, not party order, and geometry is resolved only once",()=>{
    const extra=[2,3,4,5].map(x=>fighter("ally"+x,"party",[],{position:{x,y:4,levelId:"base",elevation:0}}))
    for (const [i,t] of extra.entries()) t.actions=[strikes(i+1)]
    extra[3].actions[0].disabled=true
    const c=trial({extra,x:8})
    c.actor.actions.push(strikes())
    c.target.actions=[strikes(4)]
    let indices=0
    const place=c.state.world.placement
    c.state.world.placement=(...args)=>{++indices;return place(...args)}
    assert.ok(srdTargets(c)[0]===extra[2])
    assert.equal(indices,0)
    assert.ok(c.cast())
    assert.equal(indices,1)
    assert.equal(effect(extra[2],key)?.reduced,false)
    assert.equal(c.actor.spellSlots[2].value,1)
    assert.ok(c.actor.concentration)
    c.sim.endConcentration(c.state,c.actor)
    assert.equal(extra[2].size.width,1)
})
test("auto can debuff an armed enemy and a forced self mode always stays on the caster",()=>{
    for (const mode of [undefined,"reduce","self-reduce","self-enlarge","enlarge"]){
        const c=trial()
        c.target.actions=[strikes(2)]
        c.action.srd.sizeMode=mode
        const self=mode && mode!=="reduce"
        const subject=self?c.actor:c.target
        subject.saveBonuses.con=0
        let rolls=0
        c.roller.d20=()=>{++rolls;return 2}
        assert.ok(c.cast(),mode)
        assert.equal(rolls,self?0:1)
        const e=effect(subject,key)
        assert.equal(e?.reduced,!self||mode==="self-reduce",mode)
        assert.equal(e?.remaining,10)
        assert.ok(!effect(self?c.target:c.actor,key))
    }
})
test("hostile reduction is paid and saves once with Constitution, including heightened spell",()=>{
    for(const high of [true,false]) for(const pass of [true,false]){
        const c=trial()
        Object.assign(c.action.srd,{sizeMode:"reduce",...(high?{metamagic:"heightened-spell"}:{})})
        c.target.saveBonuses.con=4
        c.target.saveBonuses.dex=-8
        c.target.saveBonuses.wis=-8
        let rolls=0,disadvantage
        c.roller.d20=mode=>{rolls++;disadvantage=!!mode.disadvantage;return pass?14:2}
        assert.ok(srdActionScore(c)>0)
        assert.equal(rolls,0)
        assert.ok(c.cast())
        assert.equal(rolls,1)
        assert.equal(disadvantage,high)
        assert.equal(c.actor.spellSlots[2].value,1)
        assert.equal(c.actor.actionSlotsRemaining,0)
        assert.equal(!!effect(c.target,key),!pass)
        assert.equal(!!c.actor.concentration,!pass)
        if (!pass) {
            const mode={}
            srdEvent({...c,actor:c.target},"saveMode",{ability:"str",action:c.action,mode})
            assert.equal(mode.disadvantage,true)
            assert.equal(c.target.srd.sizeRank,1)
            c.sim.endConcentration(c.state,c.actor)
            assert.equal(c.target.srd.sizeRank,undefined)
        }
    }
})
test("unsupported, unseen, out of reach and duplicate declarations cannot pay, reveal, or end concentration",()=>{
    for (const reason of ["wall","distance","hidden","inactive","invalid","twin","heightened","duplicate"]) {
        const c=trial(reason==="wall"?{walls:[wall(4)]}:reason==="distance"?{x:11}:{})
        const {actor,target,state,action}=c
        action.srd.sizeMode=reason==="heightened"?"self-enlarge":"reduce"
        if(reason==="invalid") action.srd.sizeMode="giant"
        if(reason==="hidden")target.hidden=true
        if(reason==="inactive")target.engaged=false
        if(reason==="twin")action.srd.metamagic="twinned-spell"
        if(reason==="heightened")action.srd.metamagic="heightened-spell"
        if(reason==="duplicate")change(c,target)
        actor.hidden=true
        actor.concentration={id:"prior"}
        const before=JSON.stringify(actor.spellSlots)
        assert.equal(srdTargets(c).length,0,reason)
        assert.ok(!c.cast(),reason)
        assert.equal(actor.concentration?.id,"prior")
        assert.equal(actor.hidden,true)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(JSON.stringify(actor.spellSlots),before)
    }
})
test("an unwilling ally saves while a willing ally does not",()=>{
    for(const willing of [true,false]){
        const other=fighter("other","party",[],{position:{x:4,y:4,levelId:"base",elevation:0}})
        other.actions=[strikes(3)]
        other.srd.willing=willing
        const c=trial({extra:[other]})
        c.action.srd.sizeMode="enlarge"
        let saves=0
        c.roller.d20=()=>{saves++;return 20}
        assert.ok(c.cast())
        assert.equal(saves,willing?0:1)
        assert.equal(!!effect(other,key),willing)
    }
})

test("auto does not spend a slot on a group with no usable weapons, explicit choices remain possible",()=>{
    const c=trial()
    c.target.actions=[]
    assert.equal(srdActionScore(c),0)
    c.action.srd.sizeMode="self-enlarge"
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.cast())
})

test("matrix requires the real full volume, category and the caster's ongoing effect",async()=>{
    const {testEncounter,snapshot,outcomes,expectedOutcome}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=setup([key])
    const c=testEncounter(actor,action,key)
    const before=snapshot(c)
    assert.equal(expectedOutcome(key),"effect")
    assert.ok(c.sim.resolveTurnAction(c.state,actor,action,c.roller,c.roundStats))
    assert.ok(outcomes(c,before).includes("effect"))
    const subject=c.state.combatants.find(t=>effect(t,key))
    for(const field of ["width","height"]){
        subject.size[field]=1
        assert.ok(!outcomes(c,before).includes("effect"))
        subject.size[field]=2
    }
    subject.depth=1
    assert.ok(!outcomes(c,before).includes("effect"))
    subject.depth=2
    subject.srd.sizeRank=2
    assert.ok(!outcomes(c,before).includes("effect"))
    subject.srd.sizeRank=3
    actor.concentration=null
    assert.ok(!outcomes(c,before).includes("effect"))
})

test("a Small caster and a Medium ally have equal early footprints and distinct categories in the real trial",async()=>{
    const {testEncounter,snapshot,outcomes}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=setup([key])
    actor.srd.sizeRank=1
    actor.actions.push(strikes(1))
    const c=testEncounter(actor,action,key)
    const before=snapshot(c)
    assert.ok(c.sim.resolveTurnAction(c.state,actor,action,c.roller,c.roundStats))
    assert.equal(c.ally.size.width,2)
    assert.equal(c.ally.depth,2)
    assert.ok(outcomes(c,before).includes("effect"))
    assert.equal(actor.srd.sizeRank,1)
    const e=change(c,actor)
    assert.equal(actor.srd.sizeRank,2)
    assert.equal(actor.size.width,1)
    detach(c,e)
    assert.equal(actor.srd.sizeRank,1)
})
