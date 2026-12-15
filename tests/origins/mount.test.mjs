import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {SimulationState} from "../../scripts/combat-simulator.mjs"

function team({same=false,gift=false,shareHP=false,range=1,delay=false}={}){
    const c=battle(rule("mounted-combat"))
    const {actor:a,target:t}=c
    const m=c.mount=c.ally("centaur")
    m.srd.sizeRank=same?2:3
    m.tokenId="centaur"
    a.tokenId="hero"
    a.srd.sizeRank=2
    a.srd.ride={tokenId:m.tokenId,shareHP}
    a.position={x:1,y:1}
    t.srd.sizeRank=2
    m.position={x:1+range,y:1}
    if(gift)add(m,rule("mount-size",{uses:3}))
    t.position={x:1,y:2}
    c.state=new SimulationState({combatants:c.state.combatants,options:c.sim.options,rng:()=>.5})
    if(!delay)c.sim.rollInitiative(c.state,c.roller)
    return c
}
test("Связь всадника требует заданную пару, подходящий размер и дистанцию. Пассажир едет вместе с союзником",()=>{
    assert.ok(!team({same:true}).actor.riding)
    assert.ok(!team({range:8}).actor.riding)
    const c=team({same:true,gift:true})
    const {actor:a,mount:m}=c
    assert.equal(a.riding?.id,m.id)
    assert.equal(m.passenger?.id,a.id)
    m.position={x:5,y:1}
    c.sim.moved(c.state,m,c.roller,c.roundStats,15)
    assert.deepEqual(a.position,m.position)
    a.position={x:5,y:5}
    c.sim.moved(c.state,a,c.roller,c.roundStats,0)
    assert.ok(!a.riding && !m.passenger)
})
test("Угроза малым даёт преимущество только в ближнем бою и исключает другого всадника",()=>{
    for(const field of ["melee","small","ranged","mounted","disabled"]){
        const c=team({same:field==="small",gift:true}),{actor:a,target:t}=c
        if(field==="mounted")t.riding={}
        if(field==="disabled")c.state.options.useAdvantage=false
        let n=0
        c.roll(.5)
        c.roller.rng=()=>++n===1?.01:.65
        const action=strike(field==="ranged"?{tags:["weaponAttack","rwak","ranged"],range:60}:{})
        assert.equal(c.attempt(t,action),field==="melee",field)
    }
})
test("Защитный манёвр скакуна тратит одну реакцию и применение на положительный урон пассажира",()=>{
    const c=team({same:true,gift:true}),{actor:a,mount:m}=c
    c.hurt(0)
    assert.equal(m.pools["origin:mount-size"],3)
    c.hurt(11)
    assert.equal(a.currentHP,115)
    assert.equal(m.pools["origin:mount-size"],2)
    c.hurt(11)
    assert.equal(a.currentHP,104)
    assert.equal(m.currentHP,120)
})

import {heal} from "../../scripts/srd/core.mjs"

test("Совместные хиты включаются только явным выбором. Лечение и спешивание сохраняют сумму и исходный резерв скакуна",()=>{
    const c=team({shareHP:true,delay:true}),{actor:a,mount:m,sim,state}=c
    a.currentHP=87
    m.currentHP=80
    sim.rollInitiative(state,c.roller)
    assert.equal(a.currentHP,167)
    assert.equal(m.maxHP,240)
    const hit=(t,value)=>sim.applyDamage(state,c.target,t,c.action,value,c.roundStats,{roller:c.roller})
    hit(m,32)
    hit(a,12)
    heal(c,a,7)
    assert.equal(m.currentHP,130)
    a.position={x:8,y:9}
    sim.moved(state,a,c.roller,c.roundStats,0)
    assert.equal(m.currentHP,80)
    assert.equal(a.currentHP,50)
    assert.equal(a.maxHP,120)
    hit(m,6)
    assert.equal(a.currentHP,50)
    assert.equal(m.currentHP,74)
})

test("Два спасброска с разными исходами, в общий запас и статистику идёт больший урон один раз независимо от порядка",()=>{
    for(const first of [true,false]){
        const c=team({shareHP:true}),{actor:a,mount:m,sim,state,target:t}=c
        const area=strike({type:"save",saveAbility:"dex",saveDC:12,isAoE:true,aoeShape:"sphere",areaSize:20,
            range:60,targetCount:8,damageFormula:"14",damageType:"fire",tags:["saveHalf"]})
        a.saveBonuses.dex=first?20:-20
        m.saveBonuses.dex=first?-20:20
        t.position={x:1,y:10}
        const targets=sim.chooseTargets(state,t,area)
        assert.ok(!targets.includes(t))
        assert.ok(targets.includes(m) && targets.includes(a))
        sim.resolveOffenseEffects(state,t,area,c.roller,c.roundStats)
        assert.equal(a.currentHP,226)
        assert.equal(m.currentHP,226)
        assert.equal(t.damageDealt,14)
        assert.equal(a.damageTaken+m.damageTaken,14)
        assert.equal(c.roundStats.enemyDamage,14)
        m.resistances=["fire"]
        sim.resolveOffenseEffects(state,t,area,c.roller,c.roundStats)
        assert.equal(a.currentHP,first?219:212)
    }
})
test("При обнулении общего запаса падают оба, если хитов хватает лишь скакуну при спешивании, падает всадник",()=>{
    for(const dismount of [true,false]){
        const c=team({shareHP:true}),{actor:a,mount:m}=c
        c.state.options.useDeathSaves=true
        c.hurt(dismount?163:241)
        if(dismount){
            assert.equal(a.lifeState,"active")
            a.position={x:7,y:6}
            c.sim.moved(c.state,a,c.roller,c.roundStats,0)
        }
        assert.ok(!a.riding && !m.passenger)
        assert.equal(a.currentHP,0)
        assert.equal(a.lifeState,"unstable")
        assert.equal(m.lifeState,dismount?"active":"unstable")
        assert.equal(m.currentHP,dismount?77:0)
    }
})

import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
test("Повтор одного и того же боя не связывает оригиналы и не удваивает общий запас в результате",()=>{
    const c=team({shareHP:true,delay:true}),{actor:a,mount:m,target:t}=c
    const input={combatants:[a,m,t],options:{seed:"ride-explicit",maxRounds:2,showDebugRun:true}}
    const before=JSON.stringify(input)
    const sim=new EncounterSimulator(input)
    const r=sim.runOnce(0),copy=sim.runOnce(0)
    assert.ok(validResult(r,2,expectedParticipants(input)))
    assert.deepEqual(copy.party,r.party)
    assert.equal(r.party[0].sharedHPWith,r.party[1].id)
    assert.equal(r.party[1].sharedHPWith,r.party[0].id)
    assert.equal(r.party[0].currentHP+r.party[1].currentHP,240-r.enemies[0].damageDealt)
    assert.equal(r.party[0].maxHP+r.party[1].maxHP,240)
    assert.equal(JSON.stringify(input),before)
    assert.ok(!a.riding && !m.passenger)
})

import {sceneEncounter} from "../../scripts/combat/scene-import.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {equipped} from "./equipment.mjs"
import {gear} from "./rebreya-gear.mjs"
test("Main mountedOn разрешается по UUID токена только в своей сцене при обоих способах импорта",()=>{
    for(const scene of ["test","copy"]){
        const doc=equipped([gear(["lchMounted"])]).doc
        const token={id:"rider",actor:doc,x:100,y:100,disposition:1,flags:{"rebreya-main":{mountedOn:"Scene."+scene+".Token.horse"}}}
        const source={id:"test",width:1200,height:800,grid:{type:1,size:100,distance:5,units:"ft"},
            tokens:[token,{id:"horse",actor:doc,x:200,y:100,disposition:1}]}
        const before=structuredClone(source)
        const {combatants:[a]}=sceneEncounter(source)
        const b=FoundryActorAdapter.fromToken({...token,parent:source})
        for(const f of [a,b]){
            assert.equal(f.srd.ride?.tokenId,scene==="test"?"horse":undefined)
            assert.ok(!f.srd.ride?.shareHP)
        }
        assert.deepEqual(source,before)
    }
})
test("Свойство Main lchMounted даёт ровно +2 к урону против цели меньше скакуна",()=>{
    for(const [mounted,rank,loss] of [[true,1,9],[true,3,7],[false,1,7]]){
        const c=equipped([gear(["lchMounted"])])
        if(mounted)c.actor.riding={srd:{sizeRank:3}}
        c.target.srd.sizeRank=rank
        assert.ok(c.attack(c.get("mtest")))
        assert.equal(c.target.currentHP,120-loss)
    }
})
