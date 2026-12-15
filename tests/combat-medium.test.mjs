import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {exerciseMedium,limitReason} from "../tools/combat-medium.mjs"

test("medium encounters run the twelve SRD presets through doors, in darkness and on open ground",
    {skip:!existsSync(packDirectory)},async()=>{
    const rows=await exerciseMedium()
    assert.equal(rows.length,72)
    assert.equal(new Set(rows.map(r=>r.label)).size,72)
    assert.equal(new Set(rows.flatMap(r=>r.party)).size,12)
    for(const foe of ["Adult Red Dragon","Young Blue Dragon","Air Elemental","Water Elemental",
        "Earth Elemental","Fire Elemental","Vampire","Ghost","Wraith","Archmage","Lich"]) {
        const meetings=rows.filter(r=>r.foes.includes(foe))
        assert.deepEqual(new Set(meetings.map(r=>r.map)),new Set(["open","dark","door"]),foe)
        assert.ok(meetings.some(r=>r.moves[foe]?.length),foe+" never acted")
    }
    assert.deepEqual(rows.filter(r=>r.issues.length).map(r=>[r.label,r.issues]).slice(0,10),[])
    assert.ok(rows.some(r=>r.openings>0))
    assert.ok(rows.every(r=>r.map==="door" || !r.openings))
    for (const [name,pattern] of [
        ["Adult Red Dragon",/^damage:Fire Breath/],["Adult Red Dragon",/^legendary:damage:Wing Attack/],
        ["Young Blue Dragon",/^damage:Lightning Breath/],["Air Elemental",/^damage:Whirlwind/],
        ["Water Elemental",/^damage:Whelm/],["Water Elemental",/^condition:restrained$/],
        ["Earth Elemental",/^damage:Slam/],["Fire Elemental",/^ignite$/],["Fire Elemental",/^damage:Touch/],
        ["Vampire",/^condition:charmed$/],["Ghost",/^condition:frightened$/],["Ghost",/^aging$/],["Wraith",/^damage:Life Drain/],
        ["Archmage",/^damage:Cone of Cold/],["Lich",/^legendary:damage:Ray of Frost/],
        ["Lich",/^legendary:damage:Disrupt Life/]
    ]) assert.ok(rows.some(r=>r.effects[name]?.some(m=>pattern.test(m))),name+" did not land "+pattern)
    for (const [name,pattern] of [
        ["Adult Red Dragon",/breath/i],["Young Blue Dragon",/breath/i],["Air Elemental",/whirlwind/i],
        ["Water Elemental",/whelm/i],["Earth Elemental",/hit:slam/i],["Fire Elemental",/hit:touch/i],
        ["Vampire",/charm/i],["Ghost",/horrifying visage/i],["Archmage",/^spell:/],["Lich",/^spell:/],["Lich",/^legendary:/]
    ]) assert.ok(rows.some(r=>r.moves[name]?.some(m=>pattern.test(m))),name+" did not use "+pattern)
})

test("the window profile uses the actual ten-round defaults and records paid and applied effects separately",
    {skip:!existsSync(packDirectory)},async()=>{
    const [row]=await exerciseMedium({filter:"rock/1/dark",profile:"window"})
    assert.equal(row.limit,10)
    assert.equal(row.deathSaves,false)
    assert.ok(row.rounds<=row.limit && row.seed==="medium:rock/1/dark:1")
    assert.deepEqual(row.issues,[])
    assert.ok(Object.values(row.effects).flat().some(a=>a.startsWith("damage:")))
    assert.ok(!Object.values(row.moves).flat().some(a=>a.startsWith("damage:")))
})

// On 18 the wounded fighter now shuts the door before a Mass Heal.
// Keep natural closures by a wounded rogue and cleric under the same rules.
for (const [seed,role] of [[18,"fighter"],[14,"rogue"],[256,"cleric"]]) {
    test("real pregens resume a red dragon battle when a wounded "+role+" closes the door to a flyer",
        {skip:!existsSync(packDirectory)},async()=>{
        let marks,full
        const [row]=await exerciseMedium({filter:"red/0/door",weaponKit:"starting",seed,inspect:(_r,play,snap)=>{
            marks=play.events
            full=snap.combatants.find(t=>t.id===role).maxHP
        }})
        assert.deepEqual(row.issues,[])
        const who=role+"-0"
        const shut=marks.findIndex(e=>e.type==="door" && !e.open && e.actorId===who)
        assert.ok(shut>0)
        const hp=marks[shut].tokens.find(t=>t.id===who).hp
        assert.ok(hp>0 && hp<full)
        if(seed===18) assert.ok(marks.slice(shut+1).some(e=>e.type==="action" && e.actorId==="cleric-0" &&
            e.round===4 && e.name==="Mass Heal"))
        assert.ok(marks.slice(0,shut).some(e=>e.type==="move" && e.actorId==="npc0-0" && e.position.elevation>0))
        const opened=marks.findIndex((e,i)=>i>shut && e.type==="door" && e.open)
        assert.ok(opened>shut)
        assert.ok(marks.slice(opened+1).some(e=>e.type==="damage" && e.amount>0))
        assert.ok(row.openings>=2)
        assert.ok(row.lastHit>5 && row.gap<5)
    })
}

test("on the original red 85 the healer reopens the gate after Mass Heal and the battle continues",
    {skip:!existsSync(packDirectory)},async()=>{
    let marks
    const [row]=await exerciseMedium({filter:"red/0/door",weaponKit:"starting",seed:85,inspect:(_r,play)=>{marks=play.events}})
    assert.deepEqual(row.issues,[])
    const care=marks.findIndex(e=>e.type==="action" && e.actorId==="cleric-0" && e.round===8 && e.name==="Mass Heal")
    assert.ok(care>0)
    assert.ok(marks.slice(0,care).some(e=>e.type==="move" && e.actorId==="npc0-0" && e.position.elevation>0))
    const closed=marks.findIndex((e,i)=>i>care && e.type==="door" && !e.open && e.actorId==="npc0-0")
    assert.ok(closed>care)
    const opened=marks.findIndex((e,i)=>i>closed && e.type==="door" && e.open && e.actorId==="cleric-0")
    assert.ok(opened>closed)
    assert.ok(marks.slice(opened+1).some(e=>e.type==="damage" && e.amount>0))
    assert.ok(row.openings>=2 && row.lastHit>5 && row.gap<5)
})

test("expiring a window during Turn Undead or death saves keeps the original outcome and reports the cause",
    {skip:!existsSync(packDirectory)},async()=>{
    // Keep the former timeout as a resolved control. It no longer reaches the limit.
    const [resolved]=await exerciseMedium({filter:"crypt/0/dark",profile:"window",seed:34,weaponKit:"starting"})
    assert.deepEqual([resolved.winner,resolved.rounds,resolved.roundLimit,resolved.issues],["party",8,false,[]])
    for (const [filter,profile,seed,reason] of [
        ["crypt/0/dark","window",6,"turned"],["lich/0/dark","extended",110,"death-saves"]
    ]) {
        const [row]=await exerciseMedium({filter,profile,seed,weaponKit:"starting"})
        assert.equal(row.winner,"timeout",filter)
        assert.equal(row.rounds,row.limit)
        assert.equal(row.atLimit,reason,filter)
        if (reason==="turned") {
            // The first seed's ghost spends the opening on its new 60-foot
            // power. Here the same four heroes also face a successful possession.
            assert.ok(row.moves.Ghost.some(m=>/possession/i.test(m)))
            assert.ok(row.effects.Ghost.includes("possess"))
        }
        assert.deepEqual(row.issues,[])
    }
})

test("an active familiar, summon or bound undead cannot mask death saves at the round limit",()=>{
    const sim=new EncounterSimulator({combatants:[]})
    const party={team:"party",currentHP:10,engaged:true}
    const dying={...party,currentHP:0,lifeState:"unstable"}
    const enemy={team:"enemy",currentHP:12,engaged:true}
    for (const follower of [{srdFamiliarOf:"hero"},{summonedById:"hero"},{srdBoundUndeadOf:"hero"}]) {
        const roster=[dying,enemy,{...party,...follower}]
        assert.equal(limitReason(sim,roster,true),"death-saves")
        assert.equal(limitReason(sim,roster,false),undefined)
        assert.equal(limitReason(sim,[...roster,party],true),undefined)
    }
    const shard={...party,summonedById:"ooze",summonSource:"ooze-split"}
    assert.equal(limitReason(sim,[dying,enemy,shard],true),undefined)
    assert.equal(limitReason(sim,[dying,enemy,{...party,currentHP:0,srdRegenerating:true}],true),undefined)
    const turned={...enemy,srdEffects:[{key:"channel-divinity-turn-undead"}]}
    assert.equal(limitReason(sim,[party,turned],true),"turned")
    assert.equal(limitReason(sim,[party,turned,{...enemy,summonedById:"wraith"}],true),undefined)
    assert.equal(limitReason(sim,[party,turned,{...enemy,srdFamiliarOf:"mage"}],true),"turned")
})

test("the scout reaches the ordinary door before the warlock can waste four rounds on friendly noise",
    {skip:!existsSync(packDirectory)},async()=>{
    let opening
    const [row]=await exerciseMedium({filter:"red/2/door",seed:7,inspect:(_r,p)=>{
        opening=p.events.find(e=>e.type==="door" && e.open)
    }})
    assert.deepEqual(row.issues,[])
    assert.ok(opening?.round<=2,"first opening on round "+opening?.round)
    assert.ok(row.gap<5 && row.winner!=="timeout")
})

test("direct tactics use an adult dragon's breath and multiple attacks, and a caster's damage spells through the door",
    {skip:!existsSync(packDirectory)},async()=>{
    let snap
    await exerciseMedium({filter:"red/1/door",seed:1,trial:true,profile:"window",inspect:(_row,_run,input)=>{snap=input}})
    const sim=new EncounterSimulator({...snap,options:{...snap.options,partyTacticalIntelligence:1,enemyTacticalIntelligence:1,
        showDebugRun:true,useTacticalVariance:true,maxRounds:30}})
    const before=JSON.stringify(snap)
    const battle=sim.runOnce(0)
    const used=id=>battle.events.filter(e=>e.type==="action" && e.actorId===id+"-0").map(e=>e.name)
    assert.ok(used("npc0").some(a=>a.includes("Breath")),JSON.stringify(used("npc0")))
    assert.ok(used("npc0").includes("Multiattack"))
    assert.ok(used("sorcerer").some(a=>a!=="Quarterstaff" && a!=="Dagger"))
    assert.ok(battle.events.some(e=>e.type==="door" && e.open))
    assert.ok(!battle.events.some(e=>e.type==="door" && !e.open))
    assert.notEqual(battle.winner,"timeout")
    assert.equal(JSON.stringify(snap),before)
})

test("a pregen uses the spare action to free the longbow against a visible flyer, paying AC and arrows separately",
    {skip:!existsSync(packDirectory)},async()=>{
    const {verticalScene}=await import("./srd/vertical-scene.mjs")
    const {fighter}=await import("./srd/duel.mjs")
    let hero
    await exerciseMedium({filter:"red/0/dark",seed:1,profile:"window",trial:true,
        inspect:(_r,_play,snap)=>{hero=snap.combatants.find(c=>c.id==="fighter")}})
    const raw=JSON.stringify(hero)
    function battle(reason) {
        const wall={id:"barrier",c:[300,0,300,1500],move:20,sight:20,light:20,sound:20}
        const neighbor=fighter("spectator","enemy",[],{position:{x:0,y:2,levelId:"base",elevation:0},start:true})
        const glass=reason==="glass"
        const {sim,state,roller,roundStats,actor,target}=verticalScene([],{x:4,
            walls:glass?[{...wall,c:[100,0,100,1500],sight:0,light:0}]:reason==="wall"?[wall]:[],
            extra:glass?[neighbor]:[]})
        const {position,id}=actor
        Object.assign(actor,hero.cloneForRun(),{id,position,engaged:true})
        target.position.elevation=reason==="ground"?0:20
        target.flying=reason!=="ground"
        if (reason==="hidden") target.hidden=true
        if (glass) {
            assert.equal(sim.distance(state,actor,neighbor),5)
            assert.ok(state.world.canSee(actor,neighbor))
            assert.ok(!state.world.lineOfEffect(actor,neighbor))
        }
        if (reason==="grab") actor.srdHold={target}
        const bow=actor.actions.find(a=>a.tags.includes("twoHanded") && a.srd?.ammunition)
        const key=bow.srd.ammunition[0].key
        assert.equal(actor.pools[key],20)
        if (reason==="empty") actor.pools[key]=0
        const axe=actor.actions.find(a=>a.srd?.thrownPool)
        if(reason!=="axe") actor.pools[axe.srd.thrownPool]=0
        const turn=()=>sim.playTurn(state,actor,roller,roundStats)
        state.options.partyTacticalIntelligence=4
        state.options.useTacticalVariance=false
        assert.equal(sim.isActionAvailable(bow,state.options,actor),false)
        const ac=actor.AC
        turn()
        if(reason && !glass) {
            assert.equal(actor.actionUses["Снять щит"],undefined,reason)
            assert.equal(actor.AC,ac,reason)
            return
        }
        assert.equal(actor.actionUses["Снять щит"],1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.srd.carriesShield,false)
        assert.equal(actor.AC,ac-2)
        assert.equal(actor.pools[key],20)
        assert.equal(actor.actionUses[bow.name],undefined)
        assert.equal(sim.isActionAvailable(bow,state.options,actor),true)
        turn()
        assert.ok(actor.actionUses[bow.name]>0)
        assert.equal(neighbor.currentHP,neighbor.maxHP)
        assert.equal(actor.pools[key],20-bow.attackCount*actor.actionUses[bow.name])
        assert.equal(actor.AC,ac-2)
        actor.pools[key]=0
        turn()
        assert.equal(actor.actionUses["Надеть щит"],1)
        assert.equal(actor.AC,ac)
    }
    for(const reason of ["","glass","axe","ground","empty","hidden","wall","grab"]) battle(reason)
    assert.equal(JSON.stringify(hero),raw)
})

test("in the original two dragon positions the fighter can take off the shield and shoot through the open passage",
    {skip:!existsSync(packDirectory)},async()=>{
    for (const [kind,profile,seed] of [["blue","window",1],["red","extended",8]]) {
        let snap
        const [row]=await exerciseMedium({filter:kind+"/0/door",profile,seed,inspect:(_r,_p,s)=>{snap=s}})
        assert.deepEqual(row.issues,[])
        const sim=new EncounterSimulator({...snap,options:{...snap.options,showDebugRun:true,useRecharge:kind!=="blue"}})
        const result=sim.runOnce()
        const byFighter=result.events.filter(e=>e.actorId==="fighter-0")
        const swap=byFighter.find(e=>e.type==="shield" && e.name==="Снять щит")
        assert.ok(swap)
        assert.ok(byFighter.some(e=>e.type==="action" && e.name.startsWith("Longbow") && e.round>swap.round))
        assert.ok(result.events.some(e=>e.type==="door" && e.open && e.round<=swap.round))
        assert.equal(result.winner,"party")
        if (kind==="blue") assert.ok(result.party.every(t=>t.currentHP>0))
        else assert.ok(!result.events.some(e=>e.type==="door" && !e.open && e.actorId==="cleric-0"))
    }
})

test("a fighter who saw the lich ignore every blade hit saves Action Surge for a productive action",
    {skip:!existsSync(packDirectory)},async()=>{
    const {frameLabel}=await import("../scripts/combat/replay-labels.mjs")
    let snap
    await exerciseMedium({filter:"lich/0/dark",seed:1,trial:true,profile:"window",weaponKit:"starting",inspect:(_,p,s)=>{snap=s}})
    const play=debug=>new EncounterSimulator({...snap,options:{...snap.options,maxRounds:30,showDebugRun:debug,
        showDecisionReasons:debug,partyTacticalIntelligence:4,enemyTacticalIntelligence:4}}).runOnce(1)
    const battle=play(true)
    const hits=battle.events.filter(e=>e.type==="damage" && e.round===4 && e.actorId==="fighter-0" && e.targetId==="npc0-0")
    assert.ok(hits.length>=2 && hits.every(e=>e.amount===0))
    assert.equal(battle.events.filter(e=>e.type==="action" && e.round===4 && e.actorId==="fighter-0" &&
        e.name.startsWith("Longsword")).length,1)
    assert.ok(hits.every(e=>e.immune && frameLabel(e).includes("иммунитет")))
    assert.ok(battle.debugLog.some(l=>l.includes("Всплеск действий") && l.includes("иммунитет")))
    const quiet=play(false)
    assert.deepEqual([quiet.winner,quiet.rounds,quiet.party,quiet.enemies],
        [battle.winner,battle.rounds,battle.party,battle.enemies])
})

test("a long duel with mundane gear shows who last dealt damage even during 28 rounds of hits",
    {skip:!existsSync(packDirectory)},async()=>{
    const {replayPace}=await import("../scripts/combat/tempo.mjs")
    let input
    await exerciseMedium({filter:"lich/0/open",profile:"window",trial:true,weaponKit:"starting",inspect:(_,p,s)=>{input=s}})
    const sim=new EncounterSimulator({...input,options:{...input.options,maxRounds:30,useDeathSaves:false,
        partyTacticalIntelligence:8,enemyTacticalIntelligence:8,showDebugRun:true}})
    const current=sim.runOnce(0),now=replayPace(current)
    assert.deepEqual([current.winner,current.rounds,now.damagingRounds,current.enemies[0].currentHP,current.party[0].currentHP],
        ["enemy",23,22,55,0])
    assert.deepEqual([now.lastPartyDamage,now.lastEnemyDamage,now.partyHitsBlocked,now.enemyHitsBlocked],[2,23,57,0])
    assert.deepEqual(current.events.filter(e=>e.round===2 && e.actorId==="cleric-0" && e.type==="action").map(e=>e.name),
        ["Spiritual Weapon","Sacred Flame"])

    // Reproduce the historical 30-round log. Decline the bonus spell, then
    // deliberately choose the still-available Bless over the new attack preference.
    const choose=sim.chooseAction
    let declined=0,manual=0
    sim.chooseAction=function(state,actor,opts) {
        const choice=choose.call(this,state,actor,opts)
        if (state.round===2 && actor.baseId==="cleric" && opts?.phase==="preAction" &&
            choice?.srd?.key==="spiritual-weapon") {declined++;return null}
        if (state.round===2 && actor.baseId==="cleric" && opts?.slot==="action" && !opts.immediate) {
            assert.equal(choice?.srd?.key,"fire-storm")
            const bless=actor.actions.find(a=>a.srd?.key==="bless")
            assert.ok(this.isActionAvailable(bless,state.options,actor) && this.canActionAffectAnyTarget(state,actor,bless))
            manual++
            return bless
        }
        return choice
    }
    const run=sim.runOnce(0),p=replayPace(run)
    assert.equal(declined,1)
    assert.equal(manual,1)
    assert.deepEqual(run.events.filter(e=>e.round===2 && e.actorId==="cleric-0" && e.type==="action").map(e=>e.name),["Bless"])
    assert.equal(run.winner,"timeout")
    assert.deepEqual([run.rounds,p.damagingRounds,run.enemies[0].currentHP,run.party[0].currentHP],[30,28,61,30])
    assert.deepEqual([p.lastPartyDamage,p.lastEnemyDamage,p.partyHitsBlocked,p.enemyHitsBlocked],[1,30,88,0])
    assert.equal(run.events.filter(e=>e.type==="damage" && e.targetId==="npc0-0" && e.immune).length,88)
})

test("level gear lets the same fighter and rogue bypass the lich's mundane immunity in the old 30-round duel",
    {skip:!existsSync(packDirectory)},async()=>{
    let input
    const [row]=await exerciseMedium({filter:"lich/0/open",profile:"window",trial:true,inspect:(_,p,s)=>{input=s}})
    assert.deepEqual(row.issues,[])
    const sim=new EncounterSimulator({...input,options:{...input.options,maxRounds:30,useDeathSaves:false,
        partyTacticalIntelligence:8,enemyTacticalIntelligence:8,showDebugRun:true}})
    const run=sim.runOnce(0)
    const hits=run.events.filter(e=>e.type==="damage" && e.targetId==="npc0-0")
    const dealt=id=>hits.filter(e=>e.actorId===id+"-0").reduce((sum,e)=>sum+e.amount,0)
    assert.deepEqual([run.winner,run.rounds,dealt("fighter"),dealt("rogue")],["party",2,23,22])
    assert.ok(!hits.some(e=>e.immune))
    assert.equal(run.enemies[0].currentHP,0)
    assert.ok(run.events.some(e=>e.type==="action" && e.actorId==="fighter-0" && e.name.includes("+3")))
})

test("medium audit separates exhausted rounds from mutual elimination and counts only complete empty rounds",async()=>{
    const {reviewMediumOutcome}=await import("../tools/combat-medium.mjs")
    const hits=[1,4].map(round=>({type:"damage",amount:3,round}))
    for(const limit of [4,10]) {
        const row={limit,issues:[]}
        reviewMediumOutcome(row,{rounds:4,events:hits,winner:"timeout",winnerReason:"bothSidesOut"},"extended",()=>assert.fail("limit"))
        assert.equal(row.winnerReason,"bothSidesOut")
        assert.equal(row.roundLimit,false)
        assert.equal(row.atLimit,undefined)
        assert.deepEqual(row.issues,[])
        assert.equal(row.gap,2)
        assert.equal(row.lastHit,4)
    }
    const row={limit:5,issues:[]}
    reviewMediumOutcome(row,{rounds:5,events:hits,winner:"timeout",winnerReason:"timeout"},"window",()=>undefined)
    assert.equal(row.roundLimit,true)
    assert.equal(row.atLimit,"recent-damage")
    assert.deepEqual(row.issues,[])
    const stall={limit:12,issues:[]}
    reviewMediumOutcome(stall,{rounds:12,events:hits,winner:"timeout",winnerReason:"timeout"},"extended",()=>undefined)
    assert.deepEqual(stall.issues,["timeout","stalled at limit"])
    assert.equal(stall.gap,8)
})

test("a minute-long summon never consumes the druid's short fight or changes a cleric's early turn at close range",
    {skip:!existsSync(packDirectory)},async()=>{
    const {captureScene}=await import("../scripts/scene/capture.mjs")
    for(const [filter,weaponKit,index,actor] of [["blue/1/open","level",1,"druid"],["lich/0/dark","starting",2,"cleric"]]) {
        let snap
        await exerciseMedium({filter,weaponKit,trial:true,profile:"window",inspect:(_r,_p,s)=>{snap=s}})
        if(actor==="cleric") {
            const scene=captureScene({grid:{size:100,distance:5,units:"ft",type:1},width:1500,height:1500,
                tokens:[{id:actor,light:{bright:20,dim:40}}]})
            snap.scene.tokens.find(t=>t.id===actor).light=scene.tokens[0].light
        }
        const source=snap.combatants.find(c=>c.id===actor)
        assert.ok(source.actions.some(a=>a.srd?.castTurns===10 && a.name.startsWith("Conjure")))
        const turns=[]
        for(const maxRounds of [10,30]){
            const sim=new EncounterSimulator({...snap,options:{...snap.options,maxRounds,showDebugRun:true}})
            const run=sim.runOnce(index)
            const actions=run.events.filter(e=>e.type==="action" && e.actorId===actor+"-0")
            assert.ok(actions.length>0)
            assert.ok(!actions.some(e=>e.name.startsWith("Conjure")),filter+" "+maxRounds)
            if(actor==="cleric") turns.push(actions.filter(e=>e.round===2).map(e=>e.name))
        }
        if(actor==="cleric") assert.deepEqual(turns,Array.from({length:2},()=>["Spiritual Weapon","Sacred Flame"]))
    }
})

test("a cleric with three spells and no attack uses the bonus weapon and the cantrip on turn one",
    {skip:!existsSync(packDirectory)},async()=>{
    let snap
    await exerciseMedium({filter:"lich/0/open",weaponKit:"starting",trial:true,profile:"window",
        inspect:(_r,_p,s)=>{snap=s}})
    const actor=snap.combatants.find(c=>c.id==="cleric")
    actor.actions=actor.actions.filter(a=>["sacred-flame","spiritual-weapon","conjure-celestial"].includes(a.srd?.key))
    assert.equal(actor.actions.length,3)
    assert.ok(actor.actions.every(a=>a.type!=="attack"))
    snap.combatants.find(t=>t.id==="npc0").position.x=8
    const sim=new EncounterSimulator({...snap,options:{...snap.options,maxRounds:10,showDebugRun:true}})
    const run=sim.runOnce(0)
    const first=run.events.filter(e=>e.type==="action" && e.round===1 && e.actorId==="cleric-0")
    assert.deepEqual(first.map(e=>e.name),["Spiritual Weapon","Sacred Flame"])
})
