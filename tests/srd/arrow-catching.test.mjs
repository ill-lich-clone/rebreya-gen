import assert from "node:assert/strict"
import {check,owner,item} from "./device-fixture.mjs"
import {wear,shield,main,invalid,invalidReaction} from "./reaction-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"
import {fighter,item as feature} from "./duel.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {attach,effect} from "../../scripts/srd/core.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"

function fight({change=main,extra=[],wall=false}={}) {
    const ally=fighter("ward","party",[],{AC:11,maxHP:42,currentHP:10,position:{x:3,y:2}})
    const user=wear(shield,change)
    const c=trial(user,[ally,...extra])
    const {state,sim,roller,roundStats,target}=c
    target.position={x:8,y:2}
    state.options.showDebugRun=true
    if(wall) {
        state.scene=captureScene({id:"test",width:1500,height:800,grid:{type:1,size:100,distance:5,units:"ft"},
            walls:[{id:"barrier",c:[300,0,300,800],move:20,sight:20}],environment:{globalLight:{enabled:true,bright:true}}})
        state.world=createSceneRuntime(state.scene)
        for(const t of state.combatants) attachWorld(state,t)
        state.world.setTokens(state.combatants)
    }
    roller.die=n=>n===20?10:1
    const attack=({tags=["ranged","rwak","weaponAttack"],bonus=7,range=60,ammo=false}={})=>{
        const a=new CombatActionModel({id:"shot",name:"shot",type:"attack",tags,range,attackBonus:bonus,
            damageFormula:"5",damageType:"piercing",conditionPayload:{id:"poisoned",level:1,supported:true}})
        if(ammo) a.srd={ammunition:[{key:"stock",cost:1,remaining:2,label:"arrow"}]}
        return a
    }
    const shoot=(t,a=attack(),aim)=>sim.resolveAttackDamage(state,target,t,a,roller,roundStats,a.attacks[0]??a,null,aim)
    return {...c,user,ally,attack,shoot}
}

check("ordinary shield AC does not gain the ranged +2 in melee, against saves or after stowing",()=>{
    for(const [tags,ranged] of [[["melee","weaponAttack"],false],[["ranged","weaponAttack"],true],[["spell","rsak"],true]]){
        const {shoot,attack,user,state,sim,target}=fight()
        const a=attack({tags,bonus:4})
        assert.equal(user.AC,13)
        const chance=sim.estimatedAttackChance(state,target,user,a,ranged,()=>false)
        assert.ok(Math.abs(chance-(ranged?.5:.6))<1e-8,chance)
        assert.equal(shoot(user,a),!ranged)
        assert.equal(user.currentHP,ranged?68:63)
        assert.ok(user.reactionAvailable)
        user.srd.carriesShield=false
        assert.ok(shoot(user,a))
        assert.equal(user.currentHP,ranged?63:58)
    }
})

check("the holder becomes the only victim of a ranged attack and its rider, paying once with two shields nearby",()=>{
    const second=wear(shield)
    second.id="second"
    second.position={x:3,y:3}
    const c=fight({extra:[second]}),{shoot,attack,user,target,state,ally}=c
    const shot=attack({ammo:true}),aim={}
    target.pools.stock=2
    assert.ok(shoot(ally,shot,aim))
    assert.ok(aim.target===user)
    assert.equal(user.currentHP,63)
    assert.equal(ally.currentHP,10)
    assert.equal(second.currentHP,68)
    assert.equal(user.reactionAvailable,false)
    assert.ok(second.reactionAvailable)
    assert.ok(user.conditions.some(e=>e.id==="poisoned") && !ally.conditions.length)
    assert.equal(user.actionSlotsRemaining,1)
    assert.equal(target.pools.stock,1)
    assert.equal(state.events.filter(e=>e.name==="Ловящий стрелы щит").length,1)
    second.reactionAvailable=false
    assert.ok(shoot(ally,shot))
    assert.equal(ally.currentHP,5)
    assert.equal(target.pools.stock,0)
})

check("the shield commits before a miss, but not before a shot exists, against an inaccessible ally or instead of a blocked sanctuary",()=>{
    const {target,user,ally,attack,shoot}=fight()
    target.pools.stock=0
    assert.ok(!shoot(ally,attack({ammo:true})))
    assert.ok(user.reactionAvailable)
    assert.ok(!shoot(ally,attack({bonus:4})))
    assert.ok(!user.reactionAvailable)
    assert.equal(ally.currentHP,10)
    assert.equal(user.currentHP,68)
    for(const change of [c=>c.user.position.x=1,c=>c.user.srd.carriesShield=false,
        c=>c.user.conditions.push({id:"incapacitated"}),c=>c.user.currentHP=2,
        c=>c.state.srdAntimagic=new Set([{actor:c.user,zone:{radius:10}}]),
        c=>c.user.srdReactionLeader={reactionAvailable:false},c=>c.user.hidden=true]){
        const c=fight()
        change(c)
        assert.ok(c.shoot(c.ally),String(change))
        assert.equal(c.ally.currentHP,5)
        assert.ok(c.user.reactionAvailable)
    }
    const w=fight({wall:true})
    assert.ok(w.shoot(w.ally))
    assert.ok(w.user.reactionAvailable)
    const s=fight()
    for (const t of [s.user,s.ally]) attach({...s,action:{id:"sanctuary",srd:{key:"sanctuary"},tags:["spell"],saveDC:30}},t)
    assert.ok(!s.shoot(s.ally))
    assert.ok(s.user.reactionAvailable && s.user.currentHP===68 && s.ally.currentHP===10)
})

check("no interception on melee, instant missiles, spent reaction, disabled activities, another origin or unbound shield",()=>{
    const m=fight()
    assert.ok(m.shoot(m.ally,m.attack({tags:["melee","weaponAttack"]})))
    assert.equal(m.user.currentHP,68)
    assert.ok(m.user.reactionAvailable)
    for (const change of [...invalid,(i,s)=>s.attuned=false,(i,s)=>s.type.baseItem="leather",...invalidReaction]){
        const c=fight({change})
        assert.ok(c.shoot(c.ally))
        assert.ok(c.user.reactionAvailable,String(change))
        assert.equal(c.ally.currentHP,5)
        if (!invalidReaction.includes(change)) assert.ok(!c.user.srd?.wards?.catchingShield)
    }
})

check("a redirected ray carries its effect and does not redirect the other beams of the spell",()=>{
    for (const key of ["ray-of-frost","ray-of-enfeeblement","scorching-ray","magic-missile"]){
        const mage=fighter("mage","enemy",[key],{position:{x:7,y:2},level:3})
        const c=fight({extra:[mage]})
        const {user,ally}=c
        const action=mage.actions.find(a=>a.srd?.key===key)
        action.attackBonus=20
        const initial=user.currentHP
        const ctx={...c,actor:mage,target:ally,action,declaredScene:[ally]}
        assert.ok(resolveSrdAction(ctx),key)
        if (key==="magic-missile") {
            assert.ok(user.reactionAvailable)
            continue
        }
        assert.ok(!user.reactionAvailable,key)
        if (key==="scorching-ray"){
            assert.equal(initial-user.currentHP,2)
            assert.equal(10-ally.currentHP,4)
        } else {
            assert.ok(effect(user,key),key)
            assert.ok(!effect(ally,key))
        }
    }
})

check("a combatant comparing two attacks values the ranged AC at selection time and only once per victim",()=>{
    for (const equipped of [true,false]){
        const {target,user,ally,state,sim}=fight()
        state.options.useAdvantage=false
        state.options.useTacticalVariance=false
        target.position={x:3,y:2}
        ally.engaged=false
        if (!equipped) user.srd.wards={}
        const pair=(range,damage)=>new CombatActionModel({type:"attack",range,damageType:"piercing",attackBonus:4,
            tags:["weaponAttack",range===5?"melee":"ranged"],damageFormula:String(damage),name:"hit"+range,id:"hit"+range})
        target.actions=[pair(60,10),pair(5,9)]
        const choice=sim.chooseAction(state,target,{slot:"action"})
        assert.equal(choice?.range,equipped?5:60)
        assert.ok(user.reactionAvailable)
    }
})

check("a redirected Ray of Enfeeblement interrupts only the actual target's memory and never doubles a twinned ray",()=>{
    const key="ray-of-enfeeblement"
    for(const twice of [false,true]){
        const mage=owner([item(key,"spells"),feature("twinned-spell"),feature("font-of-magic",{uses:{max:10}})],"sorcerer")
        mage.position={x:8,y:2}
        mage.team="enemy"
        mage.id="mage"
        mage.spellSlots={2:{max:2,value:2}}
        const c=fight({extra:[mage]})
        const {user,ally}=c
        for(const t of [ally,user]) attach({...c,action:{id:"memory",srd:{key:"modify-memory"},tags:["spell"]}},t)
        const action=mage.actions.find(a=>a.srd?.key===key && (a.srd.metamagic==="twinned-spell")===twice)
        assert.ok(action?.executable)
        action.attackBonus=20
        assert.ok(resolveSrdAction({...c,actor:mage,action,declaredScene:twice?[ally,user]:[ally]}))
        assert.equal(user.reactionAvailable,twice)
        assert.equal(!!effect(ally,key),twice)
        assert.ok(effect(user,key))
        assert.equal(!!effect(ally,"modify-memory"),!twice)
        assert.ok(!effect(user,"modify-memory"))
        assert.equal(mage.spellSlots[2].value,1)
    }
})

check("a healthy ally's three-quarters cover is factored in before volunteering for a worse attack",()=>{
    const c=fight()
    c.ally.currentHP=c.ally.maxHP
    c.ally.AC=15
    c.user.AC=16
    const w=c.start()
    w.cover=(source,victim)=>victim===c.ally ? 5 : 0
    assert.ok(!c.shoot(c.ally,c.attack({bonus:9})))
    assert.ok(c.user.reactionAvailable)
    assert.equal(c.user.currentHP,68)
})
