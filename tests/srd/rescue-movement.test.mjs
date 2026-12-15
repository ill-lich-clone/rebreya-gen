import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {canRegainHP} from "../../scripts/srd/core.mjs"

const point=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const wall={id:"gate",c:[300,0,300,1500],move:20,sight:20,sound:20,light:20}
function potion(dice="2d4+2"){
    return new CombatActionModel({id:"potion",name:"Potion",type:"heal",healingFormula:dice,tags:["potion"],
        actionSlot:"action",range:5,uses:1,targetMode:"ally"})
}
function fallen(id,x,y=2){
    const ally=fighter(id,"party",[],{position:point(x,y)})
    Object.assign(ally,{currentHP:0,lifeState:"unstable",deathFailures:1})
    ally.conditions.push({id:"unconscious"})
    return ally
}
function rescue(keys,x=5,{extra=[],walls=[],regions=[],hostile=false}={}){
    const ally=fallen("fallen",x)
    const c=verticalScene([...keys,"fire-bolt"],{x:20,extra:[ally,...extra],walls,regions})
    const {actor,target,state,sim,roller,roundStats}=c
    target.position=point(5,8)
    if(hostile){
        actor.team=ally.team="enemy"
        target.team="party"
    }
    actor.speed=30
    Object.assign(state.options,{useDeathSaves:true,showDebugRun:true,useTacticalVariance:false})
    let routes=0
    const path=state.world.path
    state.world.path=(...args)=>{if(args[1]===ally) ++routes;return path(...args)}
    const play=()=>sim.playTurn(state,actor,roller,roundStats)
    const used=name=>state.events?.some(e=>e.type==="action" && e.name?.endsWith(name))
    return {...c,ally,play,routes:()=>routes,used}
}

for(const key of ["cure-wounds","healing-word","lay-on-hands","potion"])test(key+" approaches a reachable ally before the ordinary attack, retaining only legal actions",()=>{
    const word=key==="healing-word"
    for (const gap of [5,20,35,45,65]){
        const c=rescue(key==="potion"?[]:[key],1+gap/5)
        const {actor,ally,state}=c
        if(key==="potion") actor.actions.push(potion())
        const scene=structuredClone(state.scene)
        assert.ok(c.play())
        const legal=word || gap<=35
        assert.equal(ally.currentHP>0,legal,key+" "+gap+" ft")
        assert.equal(actor.movementSpent,legal ? Math.max(0,gap-(word?60:5)) : 0)
        assert.equal(c.routes(),Number(actor.movementSpent>0))
        assert.equal(!!c.used("fire-bolt"),!legal || word)
        if (legal) {
            assert.equal(ally.lifeState,"active")
            assert.equal(ally.deathFailures,0)
            assert.equal(actor.spellSlots[1].value,word || key==="cure-wounds" ? 1 : 2)
        }
        assert.ok(!actor.actionUses.Dash)
        assert.deepEqual(state.scene,scene)
    }
})

test("a wounded enemy healer approaches a fallen ally instead of curing itself or spending a bonus spell",()=>{
    const c=rescue(["cure-wounds","spiritual-weapon"],5,{hostile:true})
    c.actor.currentHP=50
    c.play()
    assert.ok(c.ally.currentHP>0)
    assert.equal(c.actor.currentHP,50)
    assert.equal(c.actor.spellSlots[2].value,2)
    assert.ok(!c.used("spiritual-weapon"))
})

test("potion fallback on the caster cannot preempt a genuine rescue",()=>{
    const c=rescue(["heal"],8)
    c.actor.currentHP=1
    const drink=potion("10d4+20")
    c.actor.actions.push(drink)
    assert.equal(c.sim.chooseAction(c.state,c.actor)?.srd?.key,"heal")
    c.play()
    assert.ok(c.ally.currentHP>0 && c.actor.currentHP===1)
    assert.ok(c.sim.isActionAvailable(drink,c.state.options,c.actor))
    assert.equal(c.routes(),0)
})

test("stable first in the list loses to an unstable casualty with two failed saves",()=>{
    for (const remedy of ["cure-wounds","healing-word","potion"]){
        const urgent=fallen("urgent",2,3), other=fallen("less",1,3)
        urgent.deathFailures=2
        const c=rescue(remedy==="potion"?[]:[remedy],2,{extra:[other,urgent]})
        if(remedy==="potion") c.actor.actions.push(potion())
        c.ally.lifeState="stable"
        c.ally.deathFailures=0
        c.play()
        assert.ok(urgent.currentHP>0 && !other.currentHP && !c.ally.currentHP,remedy)
        assert.equal(c.routes(),0)
    }
})

test("the rescue path cannot spend Dash, pass an opaque barrier or read an unseen position",()=>{
    for(const reason of ["hidden","invisible","dead","inactive","whole","restrained","distant","no-slots","wall","silenced","primitive"]){
        const c=rescue(["cure-wounds"],reason==="distant"?10:5,{walls:reason==="wall"?[wall]:[]})
        if (reason==="hidden") c.ally.hidden=true
        if (reason==="invisible") c.ally.invisible=true
        if (reason==="dead") c.ally.dead=true
        if (reason==="inactive") c.ally.engaged=false
        if (reason==="whole") c.ally.currentHP=c.ally.maxHP
        if (reason==="restrained") c.actor.conditions.push({id:"restrained"})
        if (reason==="silenced") {
            c.actor.srdSilenced=true
            c.actor.actions[0].srd.vocal=true
        }
        if (reason==="no-slots") for(const s of Object.values(c.actor.spellSlots)) s.value=0
        if (reason==="primitive") c.state.options.partyTacticalIntelligence=1
        c.play()
        assert.equal(c.routes(),0,reason)
        assert.ok(!c.used("cure-wounds") && !c.actor.actionUses.Dash,reason)
    }
})

test("two healing options in touch range share one legal route through a transparent ordinary door",()=>{
    for(const locked of [false,true]) for(const clearShot of [false,true]){
        const c=rescue(["lay-on-hands","cure-wounds"],5,{walls:[{...wall,sight:0,door:1,ds:locked?2:0}]})
        if (clearShot) c.target.position=point(1,8)
        c.play()
        assert.equal(c.ally.currentHP>0,!locked)
        assert.equal(!!c.state.world.doors.get("gate"),!locked)
        assert.equal(c.routes(),1)
        if (locked) {
            assert.equal(!!c.used("fire-bolt"),clearShot)
            assert.ok(!c.actor.movementSpent && !c.actor.resourcesUsed)
        }
    }
})

test("an interrupted approach never spends a resource or leaves an illegal action queued",()=>{
    const c=rescue(["cure-wounds"],6)
    const {sim,state,actor}=c
    let interrupted=0
    sim.resolveOpportunityAttacks=(s,t)=>{
        if (t===actor && ++interrupted===2) {
            sim.applyDamage(s,c.target,actor,{name:"hit",type:"damage",damageType:"force",tags:[]},1000,c.roundStats,{roller:c.roller})
            return false
        }
        return true
    }
    c.play()
    assert.ok(actor.dead && interrupted===2)
    assert.equal(actor.movementSpent,5)
    assert.ok(!c.ally.currentHP && !actor.resourcesUsed && !c.used("fire-bolt"))
    assert.equal(actor.spellSlots[1].value,2)
    assert.ok(!state.events.some(e=>e.type==="heal"))
})

test("the full budget includes difficult terrain, standing up and fear before a single step",()=>{
    const rough={id:"rough",shapes:[{type:"rectangle",x:0,y:0,width:2300,height:1400}],
        behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}
    for(const mode of ["terrain","prone","fear","antiheal","blocked"]){
        const c=rescue(["cure-wounds"],6,{regions:mode==="terrain"?[rough]:[]})
        if (mode==="prone") c.actor.conditions.push({id:"prone"})
        if (mode==="fear"){
            c.target.position=point(8)
            c.actor.conditions.push({id:"frightened",sourceCombatantId:c.target.id})
        }
        if (mode==="antiheal" || mode==="blocked") {
            if(mode==="antiheal") c.ally.srdEffects=[{key:"chill-touch",actor:c.target,remaining:2}]
            else c.ally.srdMummyRot=true
            assert.ok(!canRegainHP(c.ally))
        }
        c.play()
        assert.equal(c.actor.position.x,1,mode)
        assert.equal(c.ally.currentHP,0,mode)
        assert.equal(c.actor.spellSlots[1].value,2,mode)
        assert.ok(!c.actor.actionUses.Dash && c.used("fire-bolt"),mode)
        if (mode==="antiheal" || mode==="blocked") assert.equal(c.routes(),0,mode)
    }
    const c=rescue(["cure-wounds"],5,{regions:[rough]})
    c.play()
    assert.ok(c.ally.currentHP>0)
    assert.equal(c.actor.movementSpent,30)
})

test("previews do not launch a second approach after a live reaction removes the last spell slot",()=>{
    const c=rescue(["cure-wounds"],5)
    let i=0
    c.sim.resolveOpportunityAttacks=()=>{
        if (!i++) for (const s of Object.values(c.actor.spellSlots)) s.value=0
    }
    c.play()
    assert.equal(c.routes(),1)
    assert.ok(!c.actor.resourcesUsed && !c.ally.currentHP && c.used("fire-bolt"))
    assert.ok(!c.used("cure-wounds"))
})

test("one healer chooses the cheaper reachable position once, with actual reaction attacks on the way",()=>{
    const c=rescue(["cure-wounds","healing-word"],14)
    c.target.position=point(0)
    c.target.actions.push(new CombatActionModel({id:"swing",name:"Swing",type:"attack",tags:["melee","weaponAttack"],range:5,attackBonus:30,damageFormula:"2"}))
    const prior=c.actor.currentHP
    c.play()
    assert.ok(c.actor.currentHP<prior && !c.target.reactionAvailable)
    assert.ok(c.used("healing-word") && c.ally.currentHP>0)
    assert.equal(c.routes(),1)
    assert.equal(c.actor.movementSpent,5)
})

test("a crowded battle checks a bounded set of visible casualties and tries no path without a treatment",()=>{
    for(const keys of [[],["cure-wounds","lay-on-hands"]]){
        const extra=Array.from({length:8},(_,i)=>fallen("ally"+i,5+i%3,3+Math.floor(i/3)))
        const c=rescue(keys,5,{extra,walls:[{...wall,sight:0}]})
        c.target.position=point(1,8)
        let paths=0
        const path=c.state.world.path
        c.state.world.path=(a,t,...args)=>{if(t.team===a.team)paths++;return path(a,t,...args)}
        c.play()
        assert.equal(paths,keys.length?4:0)
        assert.ok(c.used("fire-bolt"))
    }
})

const shot=()=>new CombatActionModel({id:"shot",name:"bow",type:"attack",tags:["ranged","weaponAttack"],
    range:115,attackBonus:18,damageFormula:"35"})

test("a ranged healer keeps the bonus action for a rescue before retreating by Misty Step",()=>{
    for (const x of [5,14]){
        const c=rescue(["healing-word"],x)
        const {actor,target}=c
        target.position=point(0)
        target.actions.push(new CombatActionModel({id:"bite",name:"bite",type:"attack",tags:["melee","weaponAttack"],
            range:5,attackBonus:18,damageFormula:"4"}))
        actor.actions.push(new CombatActionModel({name:"Misty Step",type:"effect",range:30,actionSlot:"bonus",
            spellLevel:2,consumesSpellSlot:true,effect:{kind:"misty-step"},tags:["spell","teleport","misty-step"]}))
        actor.actions.push(shot())
        c.play()
        assert.ok(c.ally.currentHP>0 && c.used("healing-word"))
        assert.equal(actor.spellSlots[2].value,2)
        assert.equal(actor.spellSlots[1].value,1)
        assert.ok(c.used("bow"))
    }
})

test("an urgent ranged rescue with two failures wins over a strong potion for a nearby stable ally",()=>{
    const hot=fallen("urgent",7)
    const c=rescue(["heal"],2,{extra:[hot]})
    hot.deathFailures=2
    c.ally.lifeState="stable"
    c.ally.deathFailures=0
    const draught=potion("10d4+20")
    c.actor.actions.push(draught)
    c.play()
    assert.ok(hot.currentHP>0 && !c.ally.currentHP && c.used("heal"))
    assert.ok(c.sim.isActionAvailable(draught,c.state.options,c.actor))
})

test("the archer who would decline a low-value potion does not approach, enter reach or provoke",()=>{
    const c=rescue([],5)
    c.actor.actions.push(shot(),potion())
    Object.assign(c.actor,{initiative:20})
    c.target.initiative=18
    c.ally.initiative=10
    c.play()
    assert.equal(c.routes(),0)
    assert.equal(c.actor.movementSpent,0)
    assert.ok(!c.ally.currentHP && c.used("bow"))
})

test("an ally near death takes priority over a stable neighbor whenever reachable in one ordinary move",()=>{
    for(const keys of [["cure-wounds"],["healing-word"],["lay-on-hands"],[],["heal","healing-word"],["cure-wounds","healing-word"]]){
        const word=keys.includes("healing-word")
        const label=keys.join(" ") || "potion"
        for (const gap of word?[10,65,90,100]:[5,15,35,45]){
            const urgent=fallen("urgent",1+gap/5,3)
            urgent.deathFailures=2
            const c=rescue(keys,2,{extra:[urgent]})
            c.ally.lifeState="stable"
            c.ally.deathFailures=0
            if (!keys.length) c.actor.actions.push(potion("6d4+10"))
            let paths=0
            const path=c.state.world.path
            c.state.world.path=(a,t,...args)=>{if(t.team===a.team) paths++;return path(a,t,...args)}
            c.play()
            const inRange=gap<=(word?90:35)
            const movement=inRange?Math.max(0,gap-(word?60:5)):0
            assert.equal(urgent.currentHP>0,inRange,label+" "+gap)
            assert.equal(c.ally.currentHP>0,!inRange,label+" "+gap)
            assert.equal(c.actor.movementSpent,movement,label)
            assert.equal(paths,Number(movement>0),label)
            assert.ok(!c.actor.actionUses.Dash)
            if(word) {
                assert.equal(c.actor.spellSlots[1].value,1)
                assert.ok(c.used("fire-bolt"))
            }
        }
    }
})

test("both sides prefer a reachable emergency, but equal urgency, blocked travel and forbidden healing keep a nearby rescue",()=>{
    for(const hostile of [true,false]) for(const mode of ["urgent","equal","wall","immune","unseen"]){
        const urgent=fallen("urgent",5)
        const barrier=mode==="wall"?[{...wall,sight:0}]:mode==="unseen"?[wall]:[]
        const c=rescue(["cure-wounds"],2,{extra:[urgent],hostile,walls:barrier})
        urgent.team=c.actor.team
        urgent.deathFailures=mode==="equal"?1:2
        if(mode==="immune") urgent.srd.kind="undead"
        let calls=0
        const path=c.state.world.path
        c.state.world.path=(a,t,...args)=>{if(t.team===a.team) calls++;return path(a,t,...args)}
        c.play()
        assert.equal(urgent.currentHP>0,mode==="urgent",mode)
        assert.equal(c.ally.currentHP>0,mode!=="urgent",mode)
        assert.equal(c.actor.spellSlots[1].value,1)
        assert.equal(calls,Number(mode==="wall"||mode==="urgent"))
        assert.equal(c.actor.movementSpent,mode==="urgent"?15:0)
    }
})

test("a bonus spell for a stable ally cannot block an action spell that can rescue the dying one",()=>{
    const urgent=fallen("urgent",4)
    urgent.deathFailures=2
    urgent.srd.kind="construct"
    const c=rescue(["healing-word","aid"],2,{extra:[urgent]})
    c.ally.lifeState="stable"
    c.ally.deathFailures=0
    c.play()
    assert.ok(urgent.currentHP>0 && c.ally.currentHP>0)
    assert.equal(c.actor.spellSlots[1].value,2)
    assert.equal(c.actor.spellSlots[2].value,1)
    assert.ok(c.used("aid") && !c.used("healing-word"))
})

test("a discarded main healing option cannot block the only useful bonus rescue",()=>{
    const urgent=fallen("urgent",2,3)
    urgent.deathFailures=2
    urgent.creatureType=urgent.srd.kind="construct"
    const c=rescue(["healing-word"],2,{extra:[urgent]})
    c.ally.lifeState="stable"
    c.ally.deathFailures=0
    c.actor.actions.push(shot(),new CombatActionModel({id:"patch",name:"patch",type:"heal",
        healingFormula:"1",tags:["spell"],range:5,actionSlot:"action",targetMode:"ally",spellLevel:1,consumesSpellSlot:true}))
    c.actor.actions.push(new CombatActionModel({id:"power",name:"power",type:"attack",tags:["ranged","spell","rsak"],
        range:90,damageFormula:"72",attackBonus:20,spellLevel:1,consumesSpellSlot:true}))
    c.play()
    assert.ok(c.ally.currentHP>0 && c.used("healing-word") && c.used("bow"))
    assert.equal(c.actor.spellSlots[1].value,1)
})
