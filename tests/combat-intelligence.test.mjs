import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,CombatActionModel,EncounterSimulator,SimulationState} from "../scripts/combat-simulator.mjs"
import {fighter} from "./srd/duel.mjs"
import {srdTargets} from "../scripts/srd/effects.mjs"

function attack(name,damage,extra={}) {
    return new CombatActionModel({id:name,name,type:"attack",damageFormula:String(damage),attackBonus:6,
        tags:["weaponAttack","melee","mwak"],reach:5,range:5,...extra})
}
function unit(id,team,x,y,extra={}) {
    return new CombatantModel({id,name:id,team,maxHP:90,AC:15,position:{x,y},speed:0,
        actions:[attack("Mace",8)],...extra})
}
function choice(team) {
    const other=team==="enemy"?"party":"enemy"
    const actor=unit("striker",team,0,0)
    const front=unit("guard",other,1,0,{AC:13,maxHP:100})
    const back=unit("caster",other,0,1,{AC:15,maxHP:40})
    const combatants=[actor,front,back]
    const sim=new EncounterSimulator({combatants,options:{useTacticalVariance:false,seed:"intelligence"}})
    const fail=()=>assert.fail("no rolls during a deterministic preview")
    const state=new SimulationState({options:sim.options,combatants,rng:fail,tacticalRng:fail})
    state.round=1
    const level=n=>{state.options[team+"TacticalIntelligence"]=n}
    const pick=n=>{
        level(n)
        return sim.chooseTargets(state,actor,actor.actions[0])[0]?.id
    }
    return {sim,state,actor,front,back,other,pick,level}
}

for(const team of ["party","enemy"]) {
    test(team+" 0 stays on the tank, 1 spots an obvious finish without substituting a spell",()=>{
        const {sim,state,actor,front,back,pick}=choice(team)
        actor.actions.push(new CombatActionModel({name:"Burst",type:"save",damageFormula:"70",saveDC:22,range:30}))
        assert.equal(pick(0),front.id)
        assert.equal(pick(1),front.id)
        back.currentHP=1
        assert.equal(pick(0),front.id)
        assert.equal(sim.chooseAction(state,actor).name,"Mace")
        assert.equal(pick(1),back.id)
        assert.equal(sim.chooseAction(state,actor).name,"Mace")
        back.tempHP=15
        assert.equal(pick(1),front.id)
        back.tempHP=0
        back.position.x=8
        assert.equal(pick(1),front.id)
    })

    test(team+" 1 can use an available basic ranged attack instead of an impossible melee swing",()=>{
        const {sim,state,actor,front,back,level}=choice(team)
        front.position.x=6
        back.position.x=7
        const bow=attack("Bow",6,{reach:5,range:60,tags:["weaponAttack","ranged","rwak"],uses:3})
        actor.actions.push(bow)
        level(0)
        assert.equal(sim.chooseAction(state,actor).name,"Mace")
        level(1)
        assert.equal(sim.chooseAction(state,actor).name,"Bow")
        assert.equal(bow.usesRemaining,3)
        bow.usesRemaining=0
        assert.equal(sim.chooseAction(state,actor).name,"Mace")
    })

    test(team+" each step from 2 to 10 improves focus on a wounded caster in a different real matchup",()=>{
        const {front,back,pick}=choice(team)
        back.concentration={id:"hold-person"}
        const counts=Array(11).fill(0)
        // Vary the actual opposition, never the candidate list or the seed within a comparison.
        for(const health of [1,5,10,20,30,40]) for(let ac=12;ac<=23;ac++) {
            back.currentHP=health
            back.AC=ac
            let focused=false
            for(let level=2;level<=10;level++) {
                const chosen=pick(level)
                assert.ok(chosen===front.id || chosen===back.id)
                if(focused)assert.equal(chosen,back.id,"a stronger preference cannot reverse in the same position")
                focused=chosen===back.id
                counts[level]+=Number(focused)
            }
        }
        for(let i=3;i<=10;i++)assert.ok(counts[i]>counts[i-1],(i-1)+"/"+i+"  "+counts.slice(2))
        back.currentHP=40
        back.AC=15
        assert.equal(pick(10),back.id)
        back.concentration=null
        assert.equal(pick(10),front.id)
    })

    test(team+" 10 never jitters a weaker attack variant ahead of a better one",()=>{
        const {sim,state,actor,level}=choice(team)
        actor.actions=[attack("Weak",10,{alternatives:[attack("Strong",11)]})]
        state.options.useTacticalVariance=true
        state.options.decisionVariance=.35
        level(10)
        let n=0
        state.tacticalRng=()=>[1,0][n++%2]
        assert.equal(sim.chooseAction(state,actor).name,"Strong")
    })

    test(team+" changing intelligence never changes the other team's choices when the first move is forced",()=>{
        const other=team==="party"?"enemy":"party"
        const actor=unit("first",team,1,0,{initiativeBonus:12})
        const opponent=unit("reply",other,0,0,{actions:[attack("A",3),attack("B",3)]})
        const sim=new EncounterSimulator({combatants:[actor,opponent],options:{
            seed:"separate-streams",showDebugRun:true,useInitiative:false,maxRounds:1,useTacticalVariance:true}})
        const run=(level,index)=>{
            sim.options[team+"TacticalIntelligence"]=level
            const r=sim.runOnce(index)
            const choices=r.events.filter(e=>e.type==="action").map(e=>e.name)
            assert.equal(choices[0],"Mace")
            assert.equal(choices.length,2)
            return [choices,r.party[0].currentHP,r.enemies[0].currentHP]
        }
        const replies=new Set()
        for(let i=0;i<12;i++){
            const reference=run(9,i)
            replies.add(reference[0][1])
            for(const level of [10,0,1,2,6])assert.deepEqual(run(level,i),reference,"level="+level+" run="+i)
        }
        assert.equal(replies.size,2)
    })
}

for(const team of ["party","enemy"]) {
    test(team+" spell attacks can pressure an exposed concentrating foe without abandoning an obvious finish",()=>{
        const {sim,state,front,back,level}=choice(team)
        const mage=fighter("mage",team,["fire-bolt"],{position:{x:4,y:3}})
        state.combatants[0]=mage
        front.currentHP=45
        back.currentHP=35
        front.concentration={id:"fear"}
        const ctx={sim,state,actor:mage,action:mage.actions.find(a=>a.srd?.key==="fire-bolt")}
        level(2)
        assert.equal(srdTargets(ctx)[0]?.id,back.id)
        level(10)
        assert.equal(srdTargets(ctx)[0]?.id,front.id)
        back.currentHP=1
        assert.equal(srdTargets(ctx)[0]?.id,back.id)
        back.currentHP=35
        front.concentration=null
        assert.equal(srdTargets(ctx)[0]?.id,back.id)
        front.concentration={id:"fear"}
        front.immunities=["fire"]
        assert.equal(srdTargets(ctx)[0]?.id,back.id)
    })

    test(team+" between similar expected hits, a better planner keeps the spell slot",()=>{
        const {sim,state,front,level}=choice(team)
        const mage=fighter("mage",team,["fire-bolt","magic-missile"],{position:{x:6,y:4},level:5})
        state.combatants=[mage,front]
        front.AC=9
        const slots=structuredClone(mage.spellSlots)
        const plan=n=>{level(n);return sim.chooseAction(state,mage)?.srd?.key}
        assert.equal(plan(2),"magic-missile")
        assert.equal(plan(10),"fire-bolt")
        front.currentHP=5
        assert.equal(plan(10),"magic-missile")
        assert.deepEqual(mage.spellSlots,slots)
    })
}

test("target reasoning names the visible concentration that influenced this decision",()=>{
    const {state,back,pick}=choice("enemy")
    state.options.showDecisionReasons=state.options.showDebugRun=true
    back.concentration={id:"hold-person"}
    assert.equal(pick(10),back.id)
    assert.ok(state.log.some(s=>s.includes("caster") && s.includes("концентрац") && s.includes("10/10")))
    state.log.length=0
    back.concentration=null
    assert.equal(pick(10),"guard")
    assert.ok(!state.log.some(s=>s.includes("концентрац")))
})

test("the comparison counts a changed maneuver or target, including misses, not a different roll or an opponent's move",async()=>{
    const {traceDecisions,firstDecisionDifference}=await import("../tools/combat-intelligence.mjs")
    const {actor,front,back}=choice("party")
    actor.initiativeBonus=15
    front.actions=back.actions=[]
    back.currentHP=14
    back.AC=17
    const snap={combatants:[actor,front,back],options:{maxRounds:1,seed:"first-target",useInitiative:false}}
    const before=JSON.stringify(snap)
    const battle=(rating,index=0)=>traceDecisions(snap,"party",rating,false,index)
    const low=battle(9),high=battle(10)
    const first=firstDecisionDifference(low,high,"party")
    assert.equal(first.direct,true)
    assert.equal(first.before.type,"target")
    assert.equal(first.after.type,"target")
    assert.equal(first.before.targetId,"guard-0")
    assert.equal(first.after.targetId,"caster-0")
    assert.equal(firstDecisionDifference(low,high,"enemy").direct,false)
    assert.equal(firstDecisionDifference(high,battle(10,1),"party"),null)
    assert.equal(firstDecisionDifference(high,battle(10),"party"),null)
    assert.equal(JSON.stringify(snap),before)
})

for(const team of ["party","enemy"])test(team+" Disengage risk is independent of tactical noise on a forced attack",()=>{
    const other=team==="party"?"enemy":"party"
    const arrow=attack("Bow",8,{range:60,tags:["ranged","rwak","weaponAttack"]})
    const archer=unit("archer",team,3,3,{initiativeBonus:20,speed:30,currentHP:1,actions:[arrow]})
    const guard=unit("guard",other,4,3,{actions:[attack("Mace",10,{attackBonus:10})]})
    const sim=new EncounterSimulator({combatants:[archer,guard],options:{seed:"retreat",maxRounds:1,useInitiative:false,
        showDebugRun:true,showDecisionReasons:true,opportunityRiskTolerance:.5,opportunityDisengageDropChance:.1}})
    const choose=(index,level,variance)=>{
        sim.options[team+"TacticalIntelligence"]=level
        sim.options.useTacticalVariance=variance
        const r=sim.runOnce(index)
        const a=(team==="party"?r.party:r.enemies)[0]
        const row=r.debugLog.find(l=>l.includes("archer opportunity risk"))
        assert.match(row??"",/risk tolerance 50%/)
        return [row,!!a.actionUses.Disengage,a.currentHP]
    }
    const outcomes=new Set()
    for(let i=0;i<12;i++) {
        const reference=choose(i,9,false)
        outcomes.add(reference[1])
        for(const [level,variance] of [[10,false],[9,true],[10,true],[5,true]])
            assert.deepEqual(choose(i,level,variance),reference,"one possible attack, same danger at "+level)
    }
    assert.equal(outcomes.size,2)
})

for (const team of ["party","enemy"]) {
    test(team+" scores only legal variants and can actually pay for the selected attack",()=>{
        const {sim,state,actor,level}=choice(team)
        level(10)
        actor.turnSpellCast={bonusSpell:false}
        const spell={spellLevel:1,consumesSpellSlot:true,tags:["spell","msak","melee"]}
        const legal=attack("Direct",10)
        const pick=extra=>{
            const option=attack("Alternative",90,extra)
            actor.actions=[attack("Weak",1,{alternatives:[option]}),legal]
            return sim.chooseAction(state,actor)?.name
        }
        for (const extra of [{disabled:true},{uses:1,usesRemaining:0},{recharge:5,rechargeCharged:false},
            {executable:false},{costs:[{key:"missing",cost:1}]},{actionSlot:"bonus"},spell]) {
            assert.equal(pick(extra),"Direct",JSON.stringify(extra))
        }
        state.options.useRecharge=false
        assert.equal(pick({recharge:5,rechargeCharged:false}),"Alternative")
        actor.spellSlots={1:{value:1,max:1}}
        assert.equal(pick(spell),"Alternative")
        actor.turnSpellCast.bonusSpell=true
        assert.equal(pick(spell),"Direct")
        assert.deepEqual(actor.spellSlots,{1:{value:1,max:1}})
    })

    test(team+" cannot read concentration on a target it cannot see, including direct damage and saves",()=>{
        const {state,actor,front,back,pick}=choice(team)
        state.options.showDebugRun=state.options.showDecisionReasons=true
        front.maxHP=front.currentHP=back.maxHP
        back.AC=front.AC
        back.concentration={id:"hold-person"}
        for(const type of ["damage","save","attack"]) {
            actor.actions=[attack("Ray",8,{type,saveDC:15,range:60})]
            actor.conditions=[]
            back.invisible=false
            actor.senses={}
            assert.equal(pick(10),back.id,type)
            state.log.length=0
            actor.conditions=[{id:"blinded"}]
            assert.equal(pick(10),front.id,type+"/blinded")
            actor.conditions=[]
            back.invisible=true
            assert.equal(pick(10),front.id,type+"/invisible")
            assert.ok(!state.log.some(s=>s.includes("концентрац")))
            actor.senses={blindsight:10}
            assert.equal(pick(10),back.id,type+"/blindsight")
        }
    })
}

test("a basic finisher needs to notice the wounded opponent before switching targets",()=>{
    const {actor,front,back,pick}=choice("party")
    back.currentHP=1
    back.invisible=true
    assert.equal(pick(1),front.id)
    actor.senses={blindsight:10}
    assert.equal(pick(1),back.id)
})

test("an unreachable attack variant cannot inflate a ranged choice, including a legendary action",()=>{
    for (const actionSlot of ["action","legendary"]) {
        const {actor,front,back,level,sim,state}=choice("enemy")
        level(10)
        front.position.x=back.position.x=6
        actor.legendaryActionsRemaining=1
        const ranged={actionSlot,range:60,tags:["ranged","rwak","weaponAttack"]}
        actor.actions=[attack("Weak",1,{...ranged,alternatives:[attack("Sword",90,{actionSlot})]}),attack("Bow",8,ranged)]
        const pick=()=>actionSlot==="action"?sim.chooseAction(state,actor):sim.chooseLegendaryAction(state,actor)
        assert.equal(pick()?.name,"Bow")
        front.position.x=1
        assert.equal(pick()?.name,"Sword")
        actor.actions[0].alternatives[0].disabled=true
        assert.equal(pick()?.name,"Bow")
    }
})

test("the first change includes the actual target of a direct damage action",async()=>{
    const {traceDecisions,firstDecisionDifference}=await import("../tools/combat-intelligence.mjs")
    const {actor,front,back}=choice("party")
    front.actions=back.actions=[]
    actor.actions=[new CombatActionModel({name:"Pulse",type:"damage",damageFormula:"8",range:5})]
    back.currentHP=1
    const snap={combatants:[actor,front,back],options:{maxRounds:1,seed:"direct",useInitiative:false}}
    const battle=n=>traceDecisions(snap,"party",n,false)
    const diff=firstDecisionDifference(battle(0),battle(10),"party")
    assert.equal(diff?.direct,true)
    assert.equal(diff.before.type,"target")
    assert.equal(diff.before.targetId,"guard-0")
    assert.equal(diff.after.targetId,"caster-0")
})

test("real recipients of native effects and healing appear once, previews are ignored",async()=>{
    const {traceDecisions}=await import("../tools/combat-intelligence.mjs")
    for(const heal of [true,false]) {
        const {actor,front}=choice("party")
        actor.initiativeBonus=15
        const ally=unit("ally","party",0,1,heal ? {currentHP:0,lifeState:"unstable"} : {actions:[attack("Club",30)]})
        const name=heal?"Cure":"Haste"
        actor.actions=[new CombatActionModel({name,range:30,targetMode:"allies",...(heal ?
            {type:"heal",healingFormula:"12"} :
            {type:"effect",effect:{kind:"haste",durationRounds:10,targetTeam:"allies",hastedWeaponAttack:true}})})]
        const snap={combatants:[actor,ally,front],options:{maxRounds:1,seed:"support",useInitiative:false,
            useDeathSaves:true,effectActionScoreThreshold:0}}
        const log=traceDecisions(snap,"party",10,false).decisions.filter(e=>e.actorId==="striker-0")
        assert.equal(log.find(e=>e.type==="action")?.name,name,JSON.stringify(log))
        assert.deepEqual(log.filter(e=>e.type==="target").map(e=>[e.name,e.targetId]),[[name,"ally-0"]])
    }
})

test("a saved preset can be audited without loading packs or keeping multiple battles resident",async t=>{
    const {auditIntelligence}=await import("../tools/combat-intelligence.mjs")
    const {mkdtempSync,writeFileSync,rmSync,rmdirSync}=await import("node:fs")
    const {tmpdir}=await import("node:os")
    const {join}=await import("node:path")
    const directory=mkdtempSync(join(tmpdir(),"rebreya-paired-"))
    const {actor,front,back}=choice("party")
    back.currentHP=1
    const snap={combatants:[actor,front,back],options:{maxRounds:1,seed:"medium:fixture/0/open:1"}}
    const file=join(directory,"fixture-lvl1-group1-open.json")
    t.after(()=>{rmSync(file,{force:true});rmdirSync(directory)})
    writeFileSync(file,JSON.stringify(snap))
    const r=await auditIntelligence({directory,filter:"fixture",repeats:2})
    assert.equal(r.cases,88)
    assert.equal(r.positions,2)
    assert.equal(r.groups.length,4)
    assert.ok(r.groups.every(g=>g.pairs.length===11))
    assert.equal(r.groups[0].pairs[0].direct,2)
    assert.ok(r.examples.every(e=>e.label==="fixture/0/open"))
    assert.ok(r.groups.every(g=>g.pairs.every(p=>p.unexplained===0)))
    // An obvious win for the side with the better spell is different
    // from an unexplained change of the winner without a new decision.
    for (const side of ["party","enemy"]) {
        actor.team=side
        actor.initiativeBonus=12
        actor.actions=[attack("Mace",1),new CombatActionModel({id:"pulse",name:"Pulse",type:"damage",range:5,damageFormula:"200"})]
        front.team=side==="party"?"enemy":"party"
        front.actions=[]
        snap.combatants=[actor,front]
        snap.options.useInitiative=false
        writeFileSync(file,JSON.stringify(snap))
        const measured=await auditIntelligence({directory,filter:"fixture",repeats:1})
        const pair=measured.groups.find(g=>g.team===side && !g.variance).pairs[10]
        assert.deepEqual([pair.wonBefore,pair.wonAfter,pair.winners,pair.direct,pair.unexplained],[0,1,1,1,0])
    }
    snap.options.seed="medium:fixture/1/open:1"
    writeFileSync(file,JSON.stringify(snap))
    await assert.rejects(auditIntelligence({directory,filter:"fixture"}),/seed/i)
})

for(const team of ["party","enemy"])test(team+" an unchosen option cannot reroll an ally or the next round",()=>{
    const opponent=team==="party"?"enemy":"party"
    const striker=unit("first",team,1,0,{initiativeBonus:12,actions:[attack("Club",6),attack("Feint",1)]})
    const ally=unit("ally",team,0,1,{initiativeBonus:8,actions:[attack("A",3),attack("B",3)]})
    const target=unit("guard",opponent,0,0,{maxHP:150,actions:[]})
    const sim=new EncounterSimulator({combatants:[striker,ally,target],options:{
        seed:"independent-turns",showDebugRun:true,useInitiative:false,maxRounds:2,useTacticalVariance:true}})
    const original=sim.runTurn
    let visible
    sim.runTurn=function(state,actor,...args) {
        if(actor.id==="first-0") {
            actor.actions[1].disabled=state.round===1 && !visible
            if(state.round===2)actor.actions[1]=attack("Axe",6)
        }
        return original.call(this,state,actor,...args)
    }
    const battle=(n,extra)=>{
        visible=extra
        const r=sim.runOnce(n)
        const moves=r.events.filter(e=>e.type==="action").map(e=>e.name)
        assert.equal(moves.length,4)
        assert.equal(moves[0],"Club")
        return [moves,r[team==="party"?"enemies":"party"][0].currentHP]
    }
    const variations=[new Set(),new Set()]
    for(let i=0;i<12;i++){
        const base=battle(i,false)
        assert.deepEqual(battle(i,true),base,"same paid actions before the ally, run "+i)
        variations[0].add(base[0][1])
        variations[1].add(base[0][2])
    }
    assert.deepEqual(variations.map(s=>s.size),[2,2])
})

for(const team of ["party","enemy"]) {
    test(team+" direct tactics let a caster deal damage now without inventing spell slots",()=>{
        const {sim,state,front,level}=choice(team)
        const mage=fighter("mage",team,["magic-missile","haste"],{position:{x:0,y:0},level:5,
            actions:[attack("Staff",1)],spellSlots:{1:{max:1,value:1}}})
        state.combatants=[mage,front]
        const plan=n=>{level(n);return sim.chooseAction(state,mage)}
        assert.equal(plan(0).name,"Staff")
        for(const n of [1,2,3,4,5]) assert.equal(plan(n).srd?.key,"magic-missile","rating "+n)
        assert.equal(mage.spellSlots[1].value,1)
        mage.spellSlots[1].value=0
        assert.equal(plan(1).name,"Staff")
        mage.spellSlots[1].value=1
        mage.turnSpellCast={bonusSpell:true}
        assert.equal(plan(1).name,"Staff")
    })

    test(team+" direct tactics stand and shoot instead of kiting, even with no scene",async()=>{
        const {captureScene}=await import("../scripts/scene/scene.mjs")
        const lit=captureScene({id:"arena",width:2200,height:1300,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:true,bright:true}}})
        for(const scene of [null,lit]) {
            const arrow=attack("Bow",8,{range:60,attackBonus:24,tags:["ranged","rwak","weaponAttack"]})
            const archer=unit("archer",team,9,6,{initiativeBonus:20,speed:30,start:true,actions:[arrow]})
            const guard=unit("guard",team==="party"?"enemy":"party",12,6,{speed:30,start:true})
            const sim=new EncounterSimulator({combatants:[archer,guard],scene,options:{seed:"direct",maxRounds:1,
                useInitiative:false,showDebugRun:true,useTacticalVariance:false}})
            for(const n of [0,1,2,3,4,5,6,8,10]) {
                sim.options[team+"TacticalIntelligence"]=n
                const result=sim.runOnce()
                const shooter=(team==="party"?result.party:result.enemies)[0]
                assert.equal(shooter.actionUses.Bow,1)
                assert.equal(shooter.position.x<9,n>=6,"rating "+n+" on "+(scene?.id??"plain"))
            }
        }
    })
}

test("pace uses paid events, counts damage once per round and includes initial and trailing pauses",async()=>{
    const {replayPace}=await import("../scripts/combat/tempo.mjs")
    const hit=(round,amount=5)=>({type:"damage",round,amount})
    const events=[{type:"start",round:0},{type:"dash",round:1},hit(2,0),hit(3),hit(3),
        {type:"dodge",round:4},{type:"deathSave",round:5},hit(6),{type:"finish",round:10}]
    const m=replayPace({events,rounds:10})
    assert.deepEqual([m.damagingRounds,m.gap,m.dash,m.dodge,m.deathSaves],[2,4,1,1,1])
    assert.equal(replayPace({events:[],rounds:5}).gap,5)
    assert.equal(replayPace({events:[hit(6),hit(9)],rounds:10}).gap,5)
    assert.equal(replayPace({events:[hit(1),hit(8)],rounds:10}).gap,6)
    assert.equal(replayPace({events:[],rounds:0}).gap,0)
})

test("pace compares both teams or only enemies with the same saved seed, without extending the UI limit",async t=>{
    const {auditTempo}=await import("../tools/combat-tempo.mjs")
    const {mkdtempSync,writeFileSync,rmSync,rmdirSync,readFileSync}=await import("node:fs")
    const {tmpdir}=await import("node:os")
    const {join}=await import("node:path")
    const directory=mkdtempSync(join(tmpdir(),"rebreya-tempo-"))
    const file=join(directory,"duel-lvl1-group1-open.json")
    t.after(()=>{rmSync(file,{force:true});rmdirSync(directory)})
    const {actor,front}=choice("party")
    const source=JSON.stringify({combatants:[actor,front],options:{seed:"medium:duel/0/open:1",maxRounds:10}})
    writeFileSync(file,source)
    const r=await auditTempo({directory,levels:[1,5,10],modes:["both","enemy"],repeats:2,limit:4})
    assert.equal(r.cases,12)
    assert.equal(r.groups.length,6)
    assert.ok(r.groups.every(g=>g.cases===2 && g.timeouts===2 && !g.resolvedInThreeOrFour && g.median===4))
    assert.equal(r.exceptions.length,12)
    assert.equal(readFileSync(file,"utf8"),source)
    await assert.rejects(auditTempo({directory,levels:[-1]}))
    await assert.rejects(auditTempo({directory,modes:["none"]}))
})

test("direct tactics keep an authored damage cantrip from the sheet competitive with a staff",async()=>{
    const {FoundryActorAdapter}=await import("../scripts/foundry-actor-adapter.mjs")
    const {item}=await import("./srd/duel.mjs")
    const spell=item("sacred-flame",{activation:{type:"action"},activities:{
        custom:{id:"custom",type:"save",activation:{type:"action"},range:{value:60,units:"ft"},
            save:{ability:["dex"],dc:{value:23}},damage:{parts:[{type:"radiant",custom:{enabled:true,formula:"20"}}]}}
    }})
    const {sim,state,front,level}=choice("party")
    const mage=FoundryActorAdapter.fromActor({type:"character",id:"caster",name:"Custom caster",
        items:[spell],system:{attributes:{hp:{max:30,value:30},ac:{value:10},spellcasting:"wis",spelldc:23},
            details:{level:1},spells:{},abilities:{wis:{mod:4}}}},{team:"party",source:{position:{x:0,y:0}}})
    mage.actions.push(attack("Staff",1))
    const cast=mage.actions.find(a=>a.sourceId===spell.id)
    assert.equal(cast.type,"save")
    assert.equal(cast.damageFormula,"20")
    assert.ok(cast.executable && !cast.spellLevel && !cast.consumesSpellSlot && cast.tags.includes("spell"))
    state.combatants=[mage,front]
    level(0)
    assert.equal(sim.chooseAction(state,mage).name,"Staff")
    level(1)
    assert.equal(sim.chooseAction(state,mage)?.id,cast.id)
    assert.equal(cast.damageFormula,"20")
    cast.disabled=true
    assert.equal(sim.chooseAction(state,mage).name,"Staff")
})

test("a one-sided pace label counts blocked hits separately from zeroes, self harm and environmental damage",async()=>{
    const {paceLabel,replayPace}=await import("../scripts/combat/tempo.mjs")
    const hit=(round,attackingTeam,amount,immune=false)=>({type:"damage",round,attackingTeam,amount,immune})
    const run={rounds:12,events:[hit(2,"party",2),hit(3,"party",0,true),hit(3,"party",0,true),
        hit(3,"enemy",0),hit(4,"enemy",0,true),hit(7,undefined,4),hit(10,"enemy",4),hit(12,undefined,2)]}
    const m=replayPace(run)
    assert.deepEqual([m.lastPartyDamage,m.lastEnemyDamage,m.partyHitsBlocked,m.enemyHitsBlocked],[2,10,2,1])
    assert.match(paceLabel(run,0),/Группа.*последний урон по врагам.*2.*иммунитет.*2.*Враги.*по группе.*10.*иммунитет.*1/)
    assert.equal(paceLabel({...run,rounds:9},0),"")
    assert.doesNotMatch(paceLabel({rounds:12,events:[hit(12,undefined,2)]},0),/последний урон/)
    assert.match(paceLabel({rounds:10,timeout:true,events:[hit(1,"enemy",2)]},0),/Группа.*урона по врагам нет/)
    const stopped=paceLabel({rounds:10,timeout:true,events:[hit(1,"party",0),hit(3,"enemy",0)]},0)
    assert.match(stopped,/Группа.*урона по врагам нет.*Враги.*урона по группе нет/)
    assert.doesNotMatch(stopped,/иммунитет/)
    assert.doesNotMatch(paceLabel({rounds:10,timeout:true,events:[hit(2,undefined,0)]},0),/Группа|Враги/)
})
