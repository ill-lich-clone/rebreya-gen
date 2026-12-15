import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,CombatActionModel,EncounterSimulator,SimulationState,DiceRoller} from "../scripts/combat-simulator.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {startEncounter,takeTurnSight} from "../scripts/combat/scene-combat.mjs"

const wall={id:"corner",c:[1200,300,1200,600],sight:20,sound:20,light:20,move:20}
const pos=(x,y)=>({x,y,levelId:"base",elevation:0})
function skirmish({level=10,from=pos(12,4),walls=[wall],speed=30,hide=true,dark=false}={}){
    const bow=new CombatActionModel({id:"shortbow",name:"Shortbow",damageType:"piercing",damageFormula:"1d6+2",type:"attack",attackBonus:4,
        range:80,tags:["ranged","rwak","weaponAttack"],srd:{normalRange:80}})
    const blade=new CombatActionModel({id:"blade",name:"Scimitar",damageType:"slashing",damageFormula:"1d6+2",type:"attack",attackBonus:4,
        tags:["melee","mwak","weaponAttack"]})
    const actor=new CombatantModel({id:"gob",tokenId:"gob",team:"enemy",position:from,start:true,actions:[blade,bow],
        srd:{monster:{nimbleEscape:hide}},stealth:8,speed,maxHP:7})
    const foe=new CombatantModel({id:"hero",team:"party",tokenId:"hero",position:pos(1,4),maxHP:100,speed:0,AC:12,actions:[blade]})
    const scene=captureScene({id:"corner",grid:{type:1,size:100,distance:5,units:"ft"},width:1800,height:1000,walls,
        levels:[{id:"base",elevation:{bottom:0,top:50}}],lights:dark?[{id:"light",x:150,y:450,config:{bright:10,dim:20}}]:[],
        environment:{globalLight:{enabled:!dark,bright:true}}})
    const combatants=[actor,foe]
    const sim=new EncounterSimulator({combatants,scene,options:{enemyTacticalIntelligence:level,seed:"corner",
        useTacticalVariance:false,showDebugRun:true,showDecisionReasons:true}})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.75})
    startEncounter(sim,state,scene)
    const play=()=>{
        state.round++
        sim.runTurn(state,actor,new DiceRoller(()=>.75),sim.createRoundStats(state))
        return state.events.filter(e=>e.round===state.round && e.actorId===actor.id)
    }
    return {sim,actor,foe,state,play}
}

test("the master archer takes the shot on clearing a corner instead of dashing into melee",()=>{
    const {state,actor,foe,play}=skirmish()
    assert.ok(!state.world.canSee(actor,foe))
    const events=play()
    assert.ok(events.some(e=>e.name==="Shortbow"),events.map(e=>e.type).join(","))
    assert.ok(!events.some(e=>e.type==="dash"))
    const shot=events.findIndex(e=>e.name==="Shortbow")
    const approach=events.slice(0,shot).filter(e=>e.type==="move")
    assert.ok(approach.length)
    assert.equal(approach.findIndex(e=>state.world.canSee({position:e.position,size:actor.size},foe)),approach.length-1)
    assert.ok(foe.currentHP<100)
    assert.ok(actor.movementSpent<=30)
})

test("a nimble archer returns behind actual stone, hides and fires again next turn",()=>{
    const {actor,foe,state,play}=skirmish({from:pos(12,2)})
    assert.ok(state.world.canSee(actor,foe))
    for(let round=1;round<=2;round++){
        const events=play()
        const shot=events.findIndex(e=>e.name==="Shortbow")
        assert.ok(shot>=0)
        const step=events.findIndex((e,i)=>i>shot && e.type==="move")
        assert.ok(step>shot)
        assert.ok(events.findIndex(e=>e.type==="hide")>step)
        assert.equal(events.filter(e=>e.type==="action").length,1)
        assert.ok(actor.movementSpent>0 && actor.movementSpent<=actor.speed)
        assert.equal(state.world.canSee(foe,actor),false)
    }
})

test("a wall does not grant bonus speed or a free Hide to an archer",()=>{
    for(const opts of [{level:5},{hide:false},{speed:0},{walls:[]}]){
        const {play}=skirmish({...opts,from:pos(12,2)})
        const events=play()
        assert.ok(!events.some(e=>e.type==="hide" || e.type==="dash"))
        assert.equal(events.filter(e=>e.name==="Shortbow").length,1)
    }
})

test("a ranged preview accounts for one-way visibility without expending an ambush",()=>{
    const {state,actor,foe,sim}=skirmish({dark:true,walls:[]})
    assert.equal(state.world.canSee(actor,foe),true)
    assert.equal(state.world.canSee(foe,actor),false)
    const shot=actor.actions[1]
    assert.equal(shot.attackBonus,4)
    const predict=()=>sim.estimatedAttackChance(state,actor,foe,shot,true,undefined,sim.attackDecision(state,actor))
    assert.ok(Math.abs(predict()-(1-.35**2))<1e-6)
    foe.senses.darkvision=60
    actor.sneaking=true
    actor.sneakingFrom=new Set([foe.id])
    assert.ok(Math.abs(predict()-.65)<1e-6)
    assert.ok(actor.sneakingFrom.has(foe.id))
    foe.senses.darkvision=0
    state.options.useAdvantage=false
    assert.ok(Math.abs(predict()-.65)<1e-6)
})

test("a distant physical hit gives its victim only a fixed search direction, a miss gives no lead",()=>{
    const {state,actor,foe,sim}=skirmish({dark:true,walls:[]})
    state.round=1
    const shot=roll=>sim.resolveAttackDamage(state,actor,foe,actor.actions[1],new DiceRoller(()=>roll),sim.createRoundStats(state))
    shot(.01)
    assert.ok(!foe.rally && !foe.memory.size)
    shot(.8)
    assert.ok(foe.currentHP<foe.maxHP)
    assert.ok(foe.rally && !foe.memory.size)
    assert.equal(foe.rally.position.x,foe.position.x+3)
    const point={...foe.rally.position}
    actor.position=pos(12,6)
    assert.deepEqual(foe.rally.position,point)
    assert.ok(!state.world.canSee(foe,actor))
    assert.ok(!sim.canTarget(state,foe,actor,actor.actions[1]))
})

test("an already engaged witness may investigate a visible impact without knowing the shooter",()=>{
    const {state,actor,foe,sim}=skirmish({dark:true,walls:[]})
    const witness=new CombatantModel({id:"witness",tokenId:"witness",team:"party",position:pos(2,2),maxHP:10})
    witness.engaged=true
    state.combatants.push(witness)
    state.world.setTokens(state.combatants)
    assert.ok(state.world.canSee(witness,foe) && !state.world.canSee(witness,actor))
    state.round=1
    const shoot=()=>sim.resolveAttackDamage(state,actor,foe,actor.actions[1],new DiceRoller(()=>.8),sim.createRoundStats(state))
    shoot()
    assert.deepEqual(witness.rally?.position,foe.position)
    assert.ok(!witness.memory?.size)
    const aid={...witness.rally.position}
    foe.position=pos(2,4)
    assert.deepEqual(witness.rally.position,aid)
    const alert=witness.rally={...witness.rally,alert:true}
    shoot()
    assert.equal(witness.rally,alert)
})

test("a master does not price an unreachable melee hit above a safe shot at one remaining hit point",()=>{
    for(const x of [12,7]){
        const {play,foe}=skirmish({walls:[],from:pos(x,4)})
        foe.currentHP=1
        const events=play()
        assert.ok(events.some(e=>e.name==="Shortbow"),[x,events.map(e=>e.name||e.type)].join(" "))
        assert.ok(!events.some(e=>e.type==="dash"))
    }
})

test("a master skirmisher can stay at range for equal damage but closes when the shot is ineffective",()=>{
    for(const immune of [true,false]){
        const {play,foe}=skirmish({walls:[],from:pos(7,4)})
        if(immune)foe.immunities=["piercing"]
        const events=play()
        assert.ok(events.some(e=>e.name===(immune?"Scimitar":"Shortbow")),
            [immune,events.map(e=>e.name||e.type)].join(" "))
    }
})

test("a witness who saw the impact but cannot see the attacker has its own sight check",()=>{
    for(const sees of [true,false]){
        const {state,actor,foe,sim}=skirmish({dark:true,walls:[]})
        foe.senses.darkvision=60
        const witness=new CombatantModel({id:"witness",tokenId:"witness",team:"party",position:pos(2,2),maxHP:10})
        witness.engaged=true
        if(sees)witness.senses.darkvision=60
        state.combatants.push(witness)
        state.world.setTokens(state.combatants)
        assert.ok(state.world.canSee(foe,actor) && state.world.canSee(witness,foe))
        assert.equal(state.world.canSee(witness,actor),sees)
        state.round=1
        sim.resolveAttackDamage(state,actor,foe,actor.actions[1],new DiceRoller(()=>.8),sim.createRoundStats(state))
        assert.ok(!foe.rally)
        if(sees)assert.ok(!witness.rally)
        else assert.deepEqual(witness.rally?.position,foe.position)
        assert.ok(!witness.memory?.size)
    }
})

test("a clear adjacent lane is worth a step before the shot, never an extra step",()=>{
    const waist={...wall,c:[800,300,800,440]}
    for(const [level,speed,step] of [[10,5,true],[7,5,true],[5,5,false],[10,0,false]]){
        const {play,actor,foe,state}=skirmish({level,speed,walls:[waist]})
        assert.equal(state.world.cover(actor,foe),2)
        assert.equal(state.world.cover({...actor,position:pos(12,5)},foe),0)
        const events=play()
        const shot=events.findIndex(e=>e.name==="Shortbow")
        assert.ok(shot>=0)
        assert.equal(events.filter(e=>e.type==="move").length,Number(step),"level "+level+" speed "+speed)
        if(!step)continue
        assert.ok(events.slice(0,shot).some(e=>e.type==="move"))
        assert.equal(state.world.cover(actor,foe),0)
        assert.equal(actor.movementSpent,5)
    }
})

test("a skilled archer sees a shot from just outside darkvision but respects the advantage switch",()=>{
    for(const enabled of [true,false]){
        const {play,actor,foe,state}=skirmish({walls:[],dark:true,speed:5})
        foe.senses.darkvision=55
        state.options.useAdvantage=enabled
        assert.ok(state.world.canSee(foe,actor))
        const events=play()
        assert.ok(events.some(e=>e.name==="Shortbow"))
        assert.equal(state.world.canSee(foe,actor),!enabled)
        assert.ok(state.world.canSee(actor,foe))
        assert.equal(events.filter(e=>e.type==="move").length,Number(enabled))
    }
})

test("a hero who saw a shot can investigate the firing lane, without following the hidden archer",()=>{
    const {actor,foe,state,sim,play}=skirmish({from:pos(12,2)})
    const lane={...actor.position}
    assert.equal(state.world.canSee(foe,actor),true)
    // Discard the initial contact, so we test the observed attack in isolation.
    foe.memory.clear()
    play()
    assert.equal(state.world.canSee(foe,actor),false)
    assert.deepEqual(foe.rally?.position,lane)
    assert.notDeepEqual(foe.rally.position,actor.position)
    // The initial audible alert is also allowed to identify the visible lane.
    for(const contact of foe.memory.values())assert.deepEqual(contact.position,lane)
    takeTurnSight(sim,state,foe)
    assert.equal(foe.memory.size,0)
    actor.position=pos(12,5)
    assert.deepEqual(foe.rally.position,lane)
    assert.ok(!sim.canTarget(state,foe,actor,actor.actions[1]))
    foe.speed=30
    sim.runTurn(state,foe,new DiceRoller(()=>.75),sim.createRoundStats(state))
    assert.ok(foe.position.x>1)
})

test("a guard unaware of an archer in darkness gets no location from its retreat",()=>{
    const {actor,foe,state,play}=skirmish({from:pos(12,2),dark:true})
    // Keep the observer in darkness as well. The visible lookout
    // is the only viable target before the archer ducks behind the wall.
    foe.position=pos(1,9)
    assert.equal(state.world.canSee(actor,foe),false)
    const scout=new CombatantModel({id:"lookout",tokenId:"lookout",team:"party",position:pos(2,4),maxHP:10})
    scout.engaged=true
    scout.senses.darkvision=60
    state.combatants.push(scout)
    state.world.setTokens(state.combatants)
    assert.ok(!state.world.canSee(foe,actor) && state.world.canSee(scout,actor))
    play()
    assert.equal(state.world.canSee(scout,actor),false)
    assert.ok(scout.rally?.lastShot)
    assert.ok(!foe.rally?.lastShot)
    assert.equal(foe.memory.size,0)
})

test("a skirmisher holds a dark firing lane and still withdraws from a visible closing threat",()=>{
    for(const dark of [true,false]){
        const {actor,foe,play,state}=skirmish({from:pos(6,4),walls:[],dark})
        foe.speed=30
        assert.equal(state.world.previewSight(foe,actor),!dark)
        const events=play()
        assert.ok(events.some(e=>e.name==="Shortbow"))
        assert.equal(events.some(e=>e.type==="move"),!dark)
        if (dark) assert.deepEqual(actor.position,pos(6,4))
        else assert.ok(state.world.distance(actor,foe)>25)
    }
})

test("a shooter who can still attack from darkness does not give up the lane to hide from one more observer",()=>{
    const {actor,foe,state,play}=skirmish({from:pos(12,2),dark:true})
    const scout=new CombatantModel({id:"scout",team:"party",position:pos(2,4),maxHP:100})
    scout.engaged=true
    scout.senses.darkvision=60
    state.combatants.push(scout)
    state.world.setTokens(state.combatants)
    assert.ok(state.world.canSee(actor,foe) && !state.world.canSee(foe,actor) && state.world.canSee(scout,actor))
    const events=play(),shot=events.findIndex(e=>e.name==="Shortbow")
    assert.ok(shot>=0)
    assert.ok(!events.slice(shot+1).some(e=>e.type==="move"))
    assert.equal(foe.memory.size,0)
    assert.ok(!foe.rally?.lastShot)
})

for (const mode of ["aim","hide"]) test("uses the full token footprint to avoid a marked hazard before "+mode,()=>{
    const aim=mode==="aim"
    const {state,play,actor}=skirmish(aim ? {speed:5,walls:[{...wall,c:[800,300,800,440]}]} :
        {speed:5,from:pos(12,2)})
    const initial={...actor.position}
    const edge=aim?5:3
    const inspected=[]
    state.world.hazards.push({contains:b=>{
        inspected.push([b.x,b.y,b.w,b.h])
        // Every adjacent cell is dangerous, including a retreat on the opposite side.
        return Math.abs(b.y-b.h-initial.y)>0 || Math.abs(b.x-b.w-initial.x)>0
    }})
    const events=play()
    assert.ok(events.some(e=>e.name==="Shortbow"))
    assert.ok(inspected.some(([x,y,w,h])=>x===12.5 && y===edge+.5 && w===.5 && h===.5))
    assert.ok(!events.some(e=>e.type==="move"))
    assert.deepEqual(actor.position,initial)
})

test("an archer cannot step into a visible long reach just outside normal bow range",()=>{
    const {state,play,actor,foe}=skirmish({speed:5,walls:[{...wall,c:[1100,300,1100,440]}]})
    actor.actions[1].srd.normalRange=15
    actor.actions[1].range=15
    foe.position=pos(9,4)
    const reach=new CombatActionModel({name:"Tentacle",type:"attack",reach:15,range:15,
        tags:["melee","mwak"],damageFormula:"1d8",attackBonus:6})
    const guard=new CombatantModel({id:"guard",team:"party",position:pos(10,8),speed:0,maxHP:25,actions:[reach]})
    guard.engaged=true
    state.combatants.push(guard)
    state.world.setTokens(state.combatants)
    assert.ok(state.world.canSee(actor,guard))
    assert.equal(state.world.distance(actor,guard),20)
    assert.equal(state.world.cover(actor,foe),2)
    const events=play()
    assert.ok(events.some(e=>e.name==="Shortbow"))
    assert.ok(state.world.distance(actor,guard)>15)
})

test("an adjacent observer can impose ranged pressure even without a melee attack",()=>{
    for(const closeRanged of [false,true]){
        const {state,play,actor,foe}=skirmish({speed:5,walls:[{...wall,c:[800,300,800,440]}]})
        actor.srd.closeRanged=closeRanged
        const watcher=new CombatantModel({id:"watcher",team:"party",position:pos(12,6),AC:30,
            speed:0,maxHP:15,actions:[actor.actions[1]]})
        watcher.engaged=true
        state.combatants.push(watcher)
        state.world.setTokens(state.combatants)
        assert.equal(state.world.cover(actor,foe),2)
        const events=play(),shot=events.findIndex(e=>e.name==="Shortbow")
        assert.ok(shot>=0)
        assert.equal(events.slice(0,shot).some(e=>e.type==="move"),closeRanged)
    }
})

test("a distant vulnerable enemy does not make a shot into the only reachable immune target useful",()=>{
    for(const level of [7,10]){
        const {state,actor,foe,play,sim}=skirmish({level,walls:[],from:pos(7,4)})
        state.options.useAdvantage=false
        foe.immunities=["piercing"]
        const remote=new CombatantModel({id:"remote",tokenId:"remote",team:"party",
            position:pos(17,4),maxHP:100,AC:12,speed:0})
        remote.engaged=true
        state.combatants.push(remote)
        state.world.setTokens(state.combatants)
        const bow=actor.actions[1]
        bow.range=35
        bow.srd.normalRange=35
        assert.ok(sim.canTarget(state,actor,foe,bow))
        assert.ok(state.world.canSee(actor,remote) && !sim.canTarget(state,actor,remote,bow))
        const events=play()
        assert.ok(events.some(e=>e.name==="Scimitar"),[level,events.map(e=>e.name||e.type)].join(" "))
        assert.ok(foe.currentHP<foe.maxHP)
    }
})

test("an unseen second opponent cannot change which attack a multiattack uses",()=>{
    for (const unseenImmune of [true,false]){
        const {sim,state,actor,foe}=skirmish({level:7,walls:[],from:pos(3,4)})
        foe.immunities=["piercing"]
        const unseen=new CombatantModel({id:"unseen",team:"party",maxHP:20,position:pos(7,4),
            hidden:true,AC:unseenImmune?24:10,immunities:unseenImmune?["piercing"]:[]})
        unseen.engaged=true
        state.combatants.push(unseen)
        state.world.setTokens(state.combatants)
        assert.equal(state.world.canSense(actor,unseen),false)
        const ranged=(name,damageType,damageFormula)=>({name,id:name,type:"attack",range:80,
            tags:["rwak","weaponAttack","ranged"],damageType,damageFormula,attackBonus:4})
        const part=new CombatActionModel({...ranged("Stone","bludgeoning","3"),
            alternatives:[ranged("Arrow","piercing","9")]})
        const performed=[]
        const resolve=sim.resolveAttackDamage
        sim.resolveAttackDamage=function(s,a,t,action,...args){
            performed.push(action.name)
            return resolve.call(this,s,a,t,action,...args)
        }
        state.round=1
        sim.resolveOffenseEffects(state,actor,{components:[part]},new DiceRoller(()=>.75),sim.createRoundStats(state))
        assert.deepEqual(performed,["Stone"])
        assert.equal(foe.currentHP,97)
    }
})

test("aiming checks each observer and square once in the same stationary preview",async()=>{
    const {lineUpShot}=await import("../scripts/combat/archer-cover.mjs")
    const {state,actor,sim}=skirmish({speed:5,walls:[{...wall,c:[800,300,800,440]}]})
    state.round=1
    state.turn={actor}
    const counts=new Map(),see=state.world.previewSight
    const key=t=>[t.id,t.position.x,t.position.y].join("-")
    state.world.previewSight=(a,b)=>{
        // The replay frame after travel needs fresh sight at the new position.
        const pair=key(actor)+":"+key(a)+">"+key(b)
        counts.set(pair,(counts.get(pair)||0)+1)
        return see(a,b)
    }
    const moved=lineUpShot(sim,state,actor,actor.actions[1],80,new DiceRoller(()=>.75),
        sim.createRoundStats(state),{left:()=>5,allowedStep:()=>true},()=>5)
    assert.ok(moved)
    assert.ok(counts.size>=4)
    assert.ok([...counts.keys()].some(k=>k.startsWith("gob-12-4:")))
    assert.ok([...counts.keys()].some(k=>k.startsWith(key(actor)+":")))
    assert.deepEqual([...counts].filter(([,n])=>n>1),[])
})

test("a rated legal shot does not search all targets again to prove one is in reach",()=>{
    for (const level of [6,10]) {
        const {state,actor,sim}=skirmish({level,walls:[]})
        state.round=1
        state.turn={actor}
        const canTarget=sim.canTarget
        let checks=0
        sim.canTarget=function(s,a,t,action){
            if (a===actor && action===actor.actions[1]) checks++
            return canTarget.call(this,s,a,t,action)
        }
        assert.equal(sim.chooseAction(state,actor),actor.actions[1])
        assert.equal(checks,1)
    }
})

for(const team of ["enemy","party"]) test(team+" can check the scene of a lost contact once without tracking its movement",()=>{
    function check(x,options={}){
        const screen={...wall,c:[800,500,800,700]}
        const {sim,state,actor,foe,play}=skirmish({level:5,speed:options.speed??30,walls:options.clear??[screen]})
        if(team==="party") [actor.team,foe.team]=[foe.team,actor.team]
        const start={...actor.position}
        if(!options.never) {
            takeTurnSight(sim,state,actor)
            assert.equal(actor.memory.get(foe.id).position.x,1)
        }
        foe.hidden=true
        foe.position=pos(x,1)
        if(options.danger)state.world.hazards.push({contains:()=>true})
        const events=play()
        assert.equal(actor.memory.size,0)
        assert.ok(!actor.rally)
        assert.ok(!events.some(e=>["dash","shot","damage","action","door"].includes(e.type)))
        assert.ok(!sim.canTarget(state,actor,foe,actor.actions[1]))
        if(options.clear || options.never || !actor.speed || options.danger) assert.deepEqual(actor.position,start)
        else {
            assert.equal(events.filter(e=>e.type==="move").length,1)
            assert.equal(actor.movementSpent,5)
            assert.equal(actor.position.x,start.x-1)
        }
        const after={...actor.position}
        assert.ok(!play().some(e=>e.type==="move"))
        assert.deepEqual(actor.position,after)
        return after
    }
    assert.deepEqual(check(2),check(14))
    check(2,{speed:0})
    check(2,{danger:true})
    check(2,{never:true})
    check(2,{clear:[]})
    check(2,{clear:[{...wall,c:[800,500,800,700],sight:0}]})
    // Outside the 30-foot search for ordinary doors. Walking through a
    // nearby open passage is a separate reason to move.
    check(2,{clear:[{...wall,c:[500,500,500,700],door:1,ds:1}]})
    check(2,{clear:[{...wall,c:[800,0,800,50]}]})
})

test("a lost contact cannot justify a dash or an extra step through a closed passage",()=>{
    for(const blocked of [true,false]){
        const walls=[{...wall,id:"edge",c:[800,500,800,700]}]
        if(blocked)walls.push({...wall,c:[1200,0,1200,1000],sight:0,door:1,ds:0})
        const {sim,state,actor,foe}=skirmish({level:5,walls})
        takeTurnSight(sim,state,actor)
        assert.ok(actor.memory.has(foe.id))
        foe.hidden=true
        actor.movementSpent=blocked?0:actor.speed
        state.round=1
        state.turn={actor}
        takeTurnSight(sim,state,actor)
        const before={...actor.position}
        sim.prepareMovementForAction(state,actor,actor.actions[1],new DiceRoller(()=>.75),sim.createRoundStats(state))
        assert.deepEqual(actor.position,before)
        assert.ok(state.events.every(e=>!["move","door","dash"].includes(e.type)))
    }
})

test("a sentry and a wizard do not spend the rest of the camp fight dodging behind a corner",async()=>{
    const {readFileSync}=await import("node:fs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    // Preserve the actual calibration geometry that originally stalled,
    // even when the playable example changes its starting positions.
    const original=JSON.parse(readFileSync(new URL("../docs/combat-five/goblins.json",import.meta.url),"utf8"))
    for (const [i,[x,y]] of [[15,7],[16,4],[15,10],[16,5],[16,9]].entries()) {
        const id="npc"+i
        Object.assign(original.combatants.find(t=>t.id===id).position,{x,y})
        Object.assign(original.scene.tokens.find(t=>t.id===id).position,{x,y})
    }
    for (const [i,c] of [[15,2,15,4],[15,6.5,15,7],[15,11,15,13],[12,5,12,6],[12,9,12,10]].entries()) original.scene.walls[i].c=c
    const p=readPreset(JSON.stringify(original),true)
    const sim=new EncounterSimulator({...p,options:{...p.options,showDebugRun:true,seed:"rebreya-5v5:calibrate:2"}})
    const r=sim.runOnce(107)
    assert.ok(!r.timeout || r.events.some(e=>e.round>=8 && ["shot","action","damage","move"].includes(e.type)))
})

function twoLanes() {
    const shot=skirmish({level:7,speed:5,walls:[{...wall,c:[800,300,800,440]}]})
    const {state,actor,foe}=shot
    const guard=new CombatantModel({id:"guard",name:"Guard",team:"party",position:pos(1,8),
        maxHP:40,speed:0,AC:20,actions:[actor.actions[0]]})
    guard.engaged=true
    state.combatants.push(guard)
    state.world.setTokens(state.combatants)
    assert.equal(state.world.cover(actor,foe),2)
    assert.equal(state.world.cover(actor,guard),0)
    return {...shot,guard}
}

test("a skirmisher does not line up on a different opponent from its required target",()=>{
    const {state,actor,sim,guard,play}=twoLanes()
    actor.srdNemesis=guard
    const targets=[],hit=sim.resolveAttackDamage
    sim.resolveAttackDamage=function(s,a,t,...args){
        targets.push(t.id)
        return hit.call(this,s,a,t,...args)
    }
    const events=play()
    assert.deepEqual(targets,[guard.id])
    assert.ok(events.some(e=>e.name==="Shortbow"))
    assert.equal(actor.movementSpent,0)
    assert.ok(state.log.every(t=>!t.includes("выходит на линию выстрела")))
})

test("choosing a firing position and using it costs just one tactical target selection",()=>{
    const {state,sim,actor,foe,guard}=twoLanes()
    state.round=1
    state.turn={actor}
    state.options.useTacticalVariance=true
    state.options.seed=""
    guard.maxHP=guard.currentHP=15
    actor.actionSlotsRemaining=1
    state.enemyFocus={round:1,roll:0}
    let rolls=0,selection=0
    const pick=sim.chooseTargets
    sim.chooseTargets=function(...args){selection++;return pick.apply(this,args)}
    state.tacticalRng=()=>{rolls++;return .5}
    const stats=sim.createRoundStats(state),roller=new DiceRoller(()=>.75)
    const bow=actor.actions[1]
    assert.ok(sim.prepareMovementForAction(state,actor,bow,roller,stats))
    assert.equal(selection,1)
    assert.ok(sim.resolveTurnAction(state,actor,bow,roller,stats))
    assert.equal(selection,1)
    assert.equal(rolls,2)
    assert.ok(foe.currentHP<foe.maxHP)
    assert.equal(guard.currentHP,guard.maxHP)
    assert.equal(actor.movementSpent,5)
})

test("a target lost after aiming is replaced, and a later attack makes its own decision",()=>{
    const {state,sim,actor,foe,guard}=twoLanes()
    state.round=1
    state.turn={actor}
    actor.actionSlotsRemaining=2
    const stats=sim.createRoundStats(state),roller=new DiceRoller(()=>.95)
    const bow=actor.actions[1]
    actor.srdNemesis=foe
    assert.ok(sim.prepareMovementForAction(state,actor,bow,roller,stats))
    foe.hidden=true
    assert.ok(sim.resolveTurnAction(state,actor,bow,roller,stats))
    assert.ok(guard.currentHP<guard.maxHP)
    assert.equal(foe.currentHP,foe.maxHP)
    foe.hidden=false
    actor.srdNemesis=guard
    const remaining=guard.currentHP
    assert.ok(sim.resolveTurnAction(state,actor,bow,roller,stats))
    assert.ok(guard.currentHP<remaining)
    assert.equal(foe.currentHP,foe.maxHP)
})

test("a change of action cancels the old aim even if the same bow is used again this turn",()=>{
    const {state,sim,actor,foe,guard}=twoLanes()
    state.round=1
    state.turn={actor}
    actor.actionSlotsRemaining=2
    const stats=sim.createRoundStats(state),roller=new DiceRoller(()=>.95)
    const bow=actor.actions[1]
    const other=new CombatActionModel({id:"other",name:"Other",range:80,type:"attack",damageFormula:"1d4",
        damageType:"piercing",attackBonus:6,tags:["ranged","rwak","weaponAttack"]})
    actor.actions.push(other)
    actor.srdNemesis=foe
    assert.ok(sim.prepareMovementForAction(state,actor,bow,roller,stats))
    actor.srdNemesis=guard
    assert.ok(sim.resolveTurnAction(state,actor,other,roller,stats))
    const remaining=guard.currentHP
    assert.ok(remaining<guard.maxHP)
    assert.ok(sim.resolveTurnAction(state,actor,bow,roller,stats))
    assert.ok(guard.currentHP<remaining)
    assert.equal(foe.currentHP,foe.maxHP)
})

test("a step to check a blind corner looks past the wall without tracking a concealed token",()=>{
    const walls=[{...wall,id:"long",c:[1400,200,1400,400]},{...wall,id:"short",c:[1100,500,1100,600]}]
    for (const [x,block] of [[2],[13],[2,"danger"],[2,"cost"]]) {
        const {sim,state,actor,foe,play}=skirmish({level:5,from:pos(16,4),speed:5,walls})
        foe.position=pos(3,4)
        takeTurnSight(sim,state,actor)
        assert.ok(actor.memory.has(foe.id))
        foe.hidden=true
        foe.position=pos(x,1)
        if (block==="danger") state.world.hazards.push({contains:p=>p.x===15.5 && p.y===5.5})
        if (block==="cost") {
            state.world.grid.diagonals=5
            actor.speed=30
        }
        const events=play()
        assert.deepEqual(actor.position,pos(15,block?4:5),block)
        assert.equal(actor.movementSpent,5)
        assert.equal(events.filter(e=>e.type==="move").length,1)
        assert.ok(!events.some(e=>["action","door","shot","damage","dash"].includes(e.type)))
        assert.equal(actor.memory.size,0)
        assert.ok(!play().some(e=>e.type==="move"))
    }
})

test("a search around the camp barricades can recover contact after the front line falls",async()=>{
    const {readFileSync}=await import("node:fs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const file=new URL("../docs/combat-five/goblins.json",import.meta.url)
    const p=readPreset(readFileSync(file,"utf8"),true)
    const sim=new EncounterSimulator({...p,options:{...p.options,showDebugRun:true,seed:"rebreya-5v5:calibrate:2"}})
    for (const index of [756,1164]) {
        const r=sim.runOnce(index)
        assert.ok(!r.timeout || r.events.some(e=>e.round>=8 && ["shot","action","damage"].includes(e.type)),index)
    }
})

test("GM-hidden tokens cannot grant an ambush bonus or become valid targets in a ranged forecast",()=>{
    const {state,actor,foe,sim}=skirmish({walls:[]})
    const shot=actor.actions[1]
    const chance=()=>sim.estimatedAttackChance(state,actor,foe,shot,true,undefined,sim.attackDecision(state,actor))
    assert.equal(chance(),.65)
    foe.hidden=true
    assert.ok(!sim.canTarget(state,actor,foe,shot))
    assert.equal(chance(),.65)
    foe.hidden=false
    actor.hidden=true
    assert.equal(chance(),.65)
})
