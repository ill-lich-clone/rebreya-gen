import assert from "node:assert/strict"
import {check} from "./device-fixture.mjs"
import {route,wear,dose,wall,shoes,suppress} from "./mobility-fixture.mjs"
import {activity,main} from "./reaction-fixture.mjs"
import {attach,detach,effect} from "../../scripts/srd/core.mjs"
import {check as roll} from "../../scripts/srd/checks.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"

function ledge(keys=[dose],height=20) {
    const c=route(keys,{x:4,levels:[{id:"base",elevation:{bottom:0}},{id:"upper",elevation:{bottom:height}}],
        regions:[{id:"rise",levels:["base","upper"],shapes:[{type:"rectangle",x:200,y:0,width:100,height:1400}],
            behaviors:[{type:"changeLevel",system:{movementActions:["climb"]}}]}]})
    c.target.position={x:4,y:2,levelId:"upper",elevation:height}
    c.state.world.setTokens(c.state.combatants)
    return c
}

check("climbing potion pays a dose for an hour, shortens a real level transition, and grants no spider grip",()=>{
    const c=ledge()
    const {actor,gear}=c
    assert.equal(c.cost(),50)
    actor.concentration={id:"held"}
    assert.equal(gear?.actionSlot,"action")
    assert.ok(c.cast(gear))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.pools["quantity:gear0"],0)
    assert.equal(actor.concentration?.id,"held")
    const e=effect(actor,"climbing")
    assert.equal(e?.remaining,600)
    assert.equal(c.cost(),30)
    assert.equal(actor.movement.climb,25)
    const bonus=attach({...c,action:{srd:{key:"longstrider"}}},actor)
    assert.equal(actor.movement.climb,35)
    detach(c,bonus)
    detach(c,e)
    assert.equal(c.cost(),50)
    assert.ok(!actor.movement.climb)
    c.next()
    assert.ok(!c.cast(gear))
    assert.equal(actor.actionSlotsRemaining,1)
    const wallOnly=route([dose],{z:20,walls:[wall()]})
    assert.ok(wallOnly.cast(wallOnly.gear))
    assert.equal(wallOnly.path().length,0)
})

check("only Strength (Athletics) for climbing gains advantage, including suppression and no advantage setting",()=>{
    const c=route([dose])
    const {actor,state,gear}=c
    assert.ok(c.cast(gear))
    c.roller.d20=mode=>mode.advantage?15:5
    const climb=()=>roll(c,actor,"str",30,{skill:"ath",activity:"climb"})
    for(const activity of ["climb","swim","shove","grapple",undefined]) {
        assert.equal(roll(c,actor,"str",30,{skill:"ath",activity}),activity==="climb"?18:8)
    }
    assert.equal(roll(c,actor,"str",30,{activity:"climb"}),5)
    state.options.useAdvantage=false
    assert.equal(climb(),8)
    state.options.useAdvantage=true
    const field=suppress(c)
    assert.equal(climb(),8)
    assert.ok(!actor.movement.climb)
    detach(c,field)
    assert.equal(climb(),18)
    assert.equal(actor.movement.climb,25)
})

check("a known climb can justify the potion, an unseen enemy, easy route, or existing speed cannot",()=>{
    const score=c=>srdActionScore({...c,action:c.gear})
    const c=ledge()
    assert.equal(score(c),0)
    const remember=c=>c.actor.memory.set(c.target.id,{id:c.target.id,position:{...c.target.position},size:c.target.size})
    remember(c)
    assert.ok(score(c)>0)
    assert.ok(c.sim.chooseAction(c.state,c.actor)===c.gear)
    assert.ok(c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats))
    assert.equal(c.actor.pools["quantity:gear0"],0)
    const same=ledge([dose,shoes])
    remember(same)
    assert.equal(score(same),0)
    assert.equal(score(route([dose],{x:5})),0)
})

check("a climbing dose accepts real Main purchases and rejects a bad activity, empty supply, and denied magic",()=>{
    const prepare=change=>wear([dose],{change:(d,[g])=>change(g,g.system,activity(g))})
    const good=prepare((g,s)=>{main(g);s.equipped=false;s.quantity=3;s.uses.spent=1})
    const c=route([],{actor:good})
    assert.equal(c.gear?.costs[0]?.remaining,2)
    const field=suppress(c)
    assert.ok(!c.cast(c.gear))
    assert.equal(good.actionSlotsRemaining,1)
    detach(c,field)
    assert.ok(c.cast(c.gear))
    c.next()
    assert.ok(!c.cast(c.gear))
    assert.equal(good.pools["quantity:gear0"],1)
    for(const off of [g=>delete g._stats,(g,s)=>s.source.rules="2024",(g,s)=>s.quantity=0,
        (g,s)=>s.magicAvailable=false,(g,s)=>s.type.value="oil",(g,s)=>s.uses.spent=1,(g,s,a)=>a.disabled=true,
        (g,s,a)=>a.activation.type="bonus",(g,s,a)=>a.type="heal",(g,s,a)=>a._id="bad",(g,s,a)=>a.duration.units="day",
        (g,s,a)=>a.consumption.targets=[]]) {
        assert.ok(!prepare(off).actions.some(a=>a.executable && a.sourceId==="gear0"),off.toString())
    }
})
