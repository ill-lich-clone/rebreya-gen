import test from "node:test"
import assert from "node:assert/strict"

import {existsSync} from "node:fs"
import {before,after} from "node:test"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {trialEnvironment} from "../../tools/origin-trials.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {srdCanTarget} from "../../scripts/srd/core.mjs"
import {checkMode,check} from "../../scripts/srd/checks.mjs"
import {sleepEligible} from "../../scripts/srd/hit-point-pool.mjs"
import {normalDistance} from "../../scripts/origins/strikes.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {originRule} from "../../scripts/origins/rules.mjs"
import {improveRoll} from "../../scripts/origins/rolls.mjs"
import {battle} from "./battle.mjs"
import {strike} from "./fixture.mjs"

let trial
const run=existsSync(packDirectory)?test:test.skip
before(async()=>{if(existsSync(packDirectory))({trial}=await trialEnvironment())})
after(()=>{delete globalThis.CONFIG;delete globalThis.game})
const get=async(key,extra={},classId="fighter",level=5)=>{
    const official=Number.isInteger(key)
    const race=official?"dndsu-"+key:rebreyaRaces.find(r=>r.mainId===key).id
    const choices={originSource:official?"dndsu":"rebreya",race,...extra}
    const {hero}=await trial({level,classId,choices})
    const c=battle()
    const a=c.actor=hero.cloneForRun()
    a.position={x:1,y:0}
    c.target.position={x:2,y:0}
    c.state.combatants=[a,c.target]
    c.state.turn={actor:a}
    a.actionSlotsRemaining=1
    c.roll(.55)
    return c
}
const saves=(c,action,ability="wis")=>{
    const mode={}
    c.event(c,"saveMode",{mode,ability,action})
    return !!mode.advantage
}
const blind=(c,skill,ability,opts={})=>!!checkMode(c,c.actor,ability,{skill,...opts}).advantage
const map=()=>createSceneRuntime(captureScene({id:"lane",width:1200,height:100,
    grid:{size:100,distance:5,type:1,units:"ft",diagonals:0},environment:{globalLight:{enabled:true,bright:true}}}))
run("Магический сон и очарование проверяются отдельно от яда, испуга и урона",async()=>{
    const elf=await get(84),made=await get(174),dwarf=await get(78),halfling=await get(80)
    assert.ok(!sleepEligible(elf.actor) && !sleepEligible(made.actor) && sleepEligible(halfling.actor))
    const mode=(c,id)=>saves(c,{conditionPayload:{id}})
    assert.ok(mode(halfling,"frightened") && !mode(halfling,"charmed"))
    assert.ok(mode(elf,"charmed") && !mode(elf,"frightened"))
    assert.ok(mode(dwarf,"poisoned") && !mode(dwarf,"frightened"))
    assert.ok(dwarf.actor.resistances.includes("poison"))
    assert.ok(saves(dwarf,{damageType:"poison"},"con"))
    assert.ok(!saves(dwarf,{damageType:"acid"},"con"))
})
run("Дуэргар, глубинный гном и гифф получают преимущество в конкретных обстоятельствах",async()=>{
    const d=await get(78,{"dndsu-78-variant":"duergar"})
    assert.ok(saves(d,{srd:{school:"ill"}}))
    assert.ok(!saves(d,{srd:{school:"abj"}}))
    const g=await get(83,{"dndsu-83-variant":"deep"})
    assert.ok(blind(g,"ste","dex",{terrain:"stone"}) && !blind(g,"ste","dex",{terrain:"grass"}))
    const hippo=await get(215)
    assert.ok(blind(hippo,"ath","str") && !blind(hippo,"acr","dex"))
    const rw=["rwak","weaponAttack"]
    assert.equal(normalDistance(hippo.actor,strike({tags:[...rw,"firearm"]}),40),0)
    assert.equal(normalDistance(hippo.actor,strike({tags:rw}),40),40)
})
run("Автогном тратит общий к4 на атаку, проверку или спасбросок при возможном успехе",async()=>{
    const c=await get(214),a=c.actor
    const k=originRule(a,"precision-die").resource
    assert.equal(a.pools[k],3)
    assert.equal(improveRoll(c,a,5,"save","dex"),0)
    for(const kind of ["attack","save","check"])assert.equal(improveRoll(c,a,3,kind,"dex"),3)
    assert.equal(a.pools[k],0)
    assert.equal(improveRoll(c,a,2,"attack"),0)
})
run("Длинные руки багбира действуют на своём ходу. На чужом ходу нет реакции с 10 футов",async()=>{
    const c=await get(167),a=c.actor
    c.target.position.x=3
    const sword=a.actions.find(w=>w.tags.includes("melee") && w.srd?.turnReach)
    assert.equal(sword.reach,10)
    assert.ok(c.sim.meleeStrike(c.state,a,c.target))
    c.state.turn.actor=c.target
    assert.ok(!c.sim.meleeStrike(c.state,a,c.target))
    c.target.position.x=2
    assert.ok(c.sim.meleeStrike(c.state,a,c.target))
})
run("Полуорк добавляет только кость ближнего крита. После падения сохраняет 1 хит единожды",async()=>{
    const c=await get(85),a=c.actor,t=c.target
    const hit=tags=>c.event(c,"attack",{action:strike({tags}),target:t,critical:true})
    assert.equal(hit(["weaponAttack","melee"]).length,1)
    assert.equal(hit(["weaponAttack","ranged"]).length,0)
    const pool=originRule(a,"relentless-endurance").resource
    const hurt=()=>c.sim.applyDamage(c.state,t,a,strike(),a.currentHP+1,c.roundStats,{roller:c.roller})
    hurt()
    assert.equal(a.currentHP,1)
    assert.equal(a.pools[pool],0)
    hurt()
    assert.equal(a.currentHP,0)
})
run("Маскировка полуэльфа требует слабой заслонённости. Полурослику нужен более крупный заслон",async()=>{
    const a=(await get(84,{"dndsu-84-variant":"faerun","dndsu-84-variant-faerun-heritage":"mask-of-wild"})).actor
    const c=await get(80,{"dndsu-80-variant":"lightfoot"}),h=c.actor,t=c.target,w=map()
    t.position.x=6
    const hiding=who=>w.canSee(t,who,false,false,null,null,true)
    assert.ok(hiding(a))
    w.setZones([{id:"mist",kind:"area",position:a.position,radius:5,lightlyObscured:true}])
    assert.ok(!hiding(a))
    assert.ok(hiding(h))
    w.setZones([])
    const blocker=c.enemy("block")
    blocker.position={x:3,y:0}
    blocker.srd.sizeRank=2
    w.setTokens([h,t,blocker])
    assert.ok(!hiding(h))
    assert.ok(w.path(h,t,5).some(step=>step.cost===10))
    assert.ok(!w.canPlace(h,blocker.position))
    blocker.srd.sizeRank=1
    assert.ok(hiding(h))
    assert.deepEqual(w.path(h,t,5),[])
})
run("Шустрый побег расходует бонусное действие только на отход. Орк может сближаться лишь с видимым врагом",async()=>{
    const g=await get(166)
    assert.ok(!g.sim.bonusMovement(g.actor,false))
    assert.ok(g.sim.bonusMovement(g.actor,true))
    assert.ok(g.actor.disengaged && g.actor.bonusSpent)
    const c=await get(187)
    c.target.position.x=5
    const move=x=>c.sim.aggressive(c.state,c.actor,c.target,{x,y:0})
    assert.ok(!move(0))
    c.target.hidden=true
    assert.ok(!move(2))
    c.target.hidden=false
    assert.ok(move(2) && c.actor.bonusSpent)
    assert.ok(!move(3))
})
run("Тактика стаи кобольда требует боеспособного союзника рядом с целью",async()=>{
    const c=await get(175)
    const advantage=()=>{
        const mode={}
        c.event(c,"attackMode",{action:strike(),target:c.target,mode})
        return !!mode.advantage
    }
    assert.ok(!advantage())
    const friend=c.ally("second")
    friend.position={x:3,y:0}
    assert.ok(advantage())
    friend.currentHP=0
    assert.ok(!advantage())
})
run("Панцирь гибрида Симиков повышает КД на один при допустимых доспехах и требует пятого уровня",async()=>{
    for(const [cls,diff] of [["wizard",1],["fighter",0]]){
        const build=async next=>(await get(164,{"dndsu-164-next":next},cls)).actor
        assert.equal((await build("carapace")).AC,(await build("swim")).AC+diff)
    }
    assert.ok(!originRule((await get(164,{},"wizard",4)).actor,"carapace"))
})
run("Высший эльф получает одну ячейку на круг ниже высшего. У воина ячейка не появляется",async()=>{
    for(const [level,extra] of [[1,1],[5,2],[17,8]]){
        const build=async key=>(await get(key,{},"wizard",level)).actor.spellSlots
        const a=await build("высшие-эльфы"),b=await build("гоблины")
        assert.equal(a[extra].max,b[extra].max+1)
        assert.equal(a[extra].value,b[extra].value+1)
        if(level>1)assert.equal(a[extra+1].value,b[extra+1].value)
    }
    const a=(await get("высшие-эльфы")).actor
    assert.ok(!Object.values(a.spellSlots).some(s=>s.max))
})
run("Големы защищены от превращения. Ранг и отсутствие владения проверяются только для соответствующего дара Ребреи",async()=>{
    const g=await get("големы",{mythic:"yes"})
    assert.ok(!srdCanTarget(g.target,g.actor,{srd:{key:"polymorph"}}))
    assert.ok(srdCanTarget(g.target,g.actor,{srd:{key:"fireball"}}))
    const d=await get("драконорождённые")
    assert.ok(blind(d,"itm","cha",{rank:1,targetRank:1}))
    assert.ok(!blind(d,"itm","cha",{rank:1,targetRank:2}))
    const c=await get("нефилимы",{mythic:"yes","improvement-8":featByHeading.get(2702).id},"fighter",8)
    const a=c.actor
    assert.ok(originRule(a,"untrained-check"))
    for(const trained of [false,true]){
        a.srd.skills.inv={ability:"int",total:4,proficient:trained}
        assert.equal(check(c,a,"int",12,{skill:"inv"}),16+(trained?0:1))
    }
})

run("Первые усиления гибрида Симиков проходят пресет до появления второго выбора",async()=>{
    for(const [id,key] of [["glide","glide"],["swim","respiration"]]){
        const low=await get(164,{"dndsu-164-enhance":id},"wizard",1)
        const high=await get(164,{"dndsu-164-enhance":"climb","dndsu-164-next":id},"wizard",5)
        const first=originRule(low.actor,key),later=originRule(high.actor,key)
        assert.ok(first && later)
        assert.notEqual(first.ref,later.ref)
    }
})
