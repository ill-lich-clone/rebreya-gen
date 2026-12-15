import assert from "node:assert/strict"
import {check,item,encounter} from "./magic-weapon-fixture.mjs"
import {main} from "./reaction-fixture.mjs"
import {opponent} from "../../tools/combat-origin-context.mjs"
import {suppress} from "./mobility-fixture.mjs"

async function bow({stock=6,patch={},extras=[],viaMain=false,change}={}) {
    const weapon=await item("oathbow",patch)
    change?.(weapon)
    if (viaMain) main(weapon)
    const arrows=await item("arrow",{quantity:stock})
    const c=encounter([weapon,arrows,...extras],true)
    const aim=(value=16,target=c.target,a=c.a)=>{
        const hp=target.currentHP
        c.roller.d20Result=mode=>{c.mode=mode; return {value,rolls:[value],mode:"normal"}}
        c.sim.resolveAttackDamage(c.state,c.actor,target,a,c.roller,c.roundStats,a.attacks[0])
        return hp-target.currentHP
    }
    return Object.assign(c,{pool:"uses:"+weapon.id,ammo:"quantity:"+arrows.id,aim})
}
async function dagger({patch,change,viaMain=false}={}) {
    const weapon=await item("dagger-of-venom",patch)
    change?.(weapon)
    if (viaMain) main(weapon)
    const c=encounter([weapon])
    const coat=c.actor.actions.find(a=>a.srd?.key==="coat-venom")
    const thrown=c.actor.actions.find(a=>a.tags.includes("ranged"))
    c.roller.d20=()=>14
    return {...c,coat,thrown,pool:"uses:"+weapon.id}
}

check("an oath costs only once even on a miss, arrows are per shot and only the sworn target takes extra damage",async()=>{
    const c=await bow({viaMain:true})
    const {actor,a,aim,pool,ammo}=c
    assert.equal(actor.actions.filter(x=>x.sourceId===a.sourceId).length,1)
    assert.deepEqual(a.costs,[])
    assert.equal(aim(1),0)
    assert.equal(actor.pools[pool],0)
    assert.equal(actor.pools[ammo],5)
    assert.ok(c.mode.advantage)
    assert.equal(aim(),14)
    const other=opponent("second",7,2)
    c.state.combatants.push(other)
    assert.equal(aim(14,other),5)
    assert.ok(!c.mode.advantage && !c.mode.disadvantage)
    assert.equal(aim(20),26)
    assert.equal(actor.pools[ammo],2)
    assert.equal(actor.resourcesUsed,5)
    c.target.dead=true
    assert.equal(aim(15,other),5)
    assert.ok(!c.mode.advantage)
})

check("silence prevents swearing, not subsequent attacks, normal cover and long-range penalties apply before the vow",async()=>{
    const c=await bow()
    c.target.position.x=42
    c.target.AC=20
    c.actor.srdGuards=new Set([{screen:true,guard:c.actor,actor:c.target}])
    c.actor.srdSilenced=true
    assert.equal(c.aim(15),0)
    assert.ok(c.mode.disadvantage && !c.mode.advantage)
    assert.equal(c.actor.pools[c.pool],1)
    c.actor.srdSilenced=false
    assert.equal(c.aim(15),14)
    assert.ok(c.mode.advantage && !c.mode.disadvantage)
    c.actor.srdSilenced=true
    assert.equal(c.aim(15),14)
    assert.ok(!c.mode.disadvantage)
    assert.equal(c.actor.pools[c.pool],0)
})

check("full cover, no arrows, no attunement or an inactive effect cannot grant a vow",async()=>{
    const empty=await bow({stock:0})
    assert.ok(!empty.sim.isActionAvailable(empty.a,empty.state.options,empty.actor))
    assert.equal(empty.aim(),0)
    assert.equal(empty.actor.pools[empty.pool],1)
    const blocked=await bow()
    blocked.start().cover=()=>Infinity
    assert.equal(blocked.aim(),0)
    assert.equal(blocked.actor.pools[blocked.pool],1)
    assert.equal(blocked.actor.pools[blocked.ammo],6)
    for(const patch of [{attuned:false},{magicAvailable:false},{uses:{max:"1",spent:1}}]) {
        const c=await bow({patch})
        assert.equal(c.aim(),5)
        assert.equal(c.actor.resourcesUsed,1)
        assert.ok(!c.mode.advantage)
    }
    const c=await bow()
    c.target.position.x=4
    c.start()
    suppress(c)
    assert.equal(c.aim(),5)
    assert.equal(c.actor.pools[c.pool],1)
})

check("a living sworn foe penalizes a different weapon but not a spell, then releases the penalty on death",async()=>{
    const sword=await item("longsword")
    const c=await bow({extras:[sword]})
    c.aim()
    const other=opponent("second",3,2)
    c.state.combatants.push(other)
    const attack=c.actor.actions.find(a=>a.sourceId===sword.id)
    c.aim(14,other,attack)
    assert.ok(c.mode.disadvantage)
    const spell={...attack,type:"attack",tags:["spell","msak"],attacks:[{...attack.attacks[0],tags:["spell","msak"]}]}
    c.aim(14,other,spell)
    assert.ok(!c.mode.disadvantage)
    c.target.dead=true
    c.aim(14,other,attack)
    assert.ok(!c.mode.disadvantage)
})

check("the AI prefers the sworn enemy on a later turn and actually consumes a second arrow",async()=>{
    const c=await bow()
    const other=opponent("second",6,2)
    c.state.combatants.unshift(other)
    c.aim(1)
    c.roller.d20Result=()=>({value:12,rolls:[12],mode:"normal"})
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(other.currentHP,150)
    assert.equal(c.target.currentHP,136)
    assert.equal(c.actor.pools[c.ammo],4)
    assert.equal(c.actor.pools[c.pool],0)
})

check("Venom is prepared with an action and charge, consumed on the first hit rather than the first attack",async()=>{
    const c=await dagger({viaMain:true})
    const {actor,coat,hit,pool,target}=c
    assert.deepEqual(actor.actions.filter(a=>a.sourceId===c.a.sourceId).map(a=>a.type).sort(),["attack","attack","srd"])
    assert.ok(coat)
    assert.equal(hit(14),6)
    assert.equal(actor.pools[pool],1)
    assert.ok(c.cast(coat))
    assert.equal(actor.pools[pool],0)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(hit(1),0)
    assert.equal(hit(20),15)
    assert.ok(target.conditions.some(a=>a.id==="poisoned"))
    assert.equal(hit(14),6)
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!c.sim.isActionAvailable(coat,c.state.options,actor))
    c.event(c,"end")
    for(let i=0;i<10;i++) c.event(c,"start")
    assert.ok(!target.conditions.some(a=>a.id==="poisoned"))
})

check("a successful poison save, immunity and expiration all leave only the normal dagger strike",async()=>{
    for (const mode of ["save","immune","expires"]) {
        const c=await dagger()
        assert.ok(c.coat && c.cast(c.coat))
        if (mode==="save") c.roller.d20=()=>15
        if (mode==="immune") {
            c.target.immunities=["poison"]
            c.target.conditionImmunities=["poisoned"]
        }
        if (mode==="expires") for(let i=0;i<10;i++) c.event(c,"start")
        assert.equal(c.hit(14),6)
        assert.ok(!c.target.conditions.some(a=>a.id==="poisoned"))
        c.roller.d20=()=>1
        c.target.immunities=c.target.conditionImmunities=[]
        assert.equal(c.hit(14),6)
    }
})

check("the same thrown dagger delivers its coating once and lands without cloning the daily use",async()=>{
    const c=await dagger()
    assert.ok(c.coat && c.cast(c.coat))
    c.target.position.x=5
    c.roller.d20Result=()=>({value:14,rolls:[14],mode:"normal"})
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.thrown,c.roller,c.roundStats,c.thrown.attacks[0])
    assert.equal(c.target.currentHP,138)
    assert.ok(c.target.conditions.some(e=>e.id==="poisoned"))
    assert.equal(c.actor.pools[c.pool],0)
    assert.equal(c.actor.pools["quantity:"+c.a.sourceId],0)
    assert.equal(c.state.srdObjects.length,1)
})

check("the AI coats the dagger while closing from a distance and never attacks on the same action",async()=>{
    const c=await dagger()
    c.target.position.x=21
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(c.actor.pools[c.pool],0)
    assert.equal(c.actor.pools["quantity:"+c.a.sourceId],1)
    assert.equal(c.target.currentHP,150)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.resourcesUsed,1)
})

check("a priced primary, a suppressed coating and an authored additional action preserve their ownership",async()=>{
    const c=await bow({change:doc=>{
        const a=doc.system.activities
        a.dnd5eactivity000.consumption.targets[0].value="2"
        doc.system.uses.max="2"
        a.custom={...structuredClone(a.D5yTXUwcRcP6znlD),_id:"custom",name:"Extra"}
    }})
    assert.equal(c.a.costs[0]?.cost,2)
    assert.ok(c.actor.actions.some(a=>a.id.endsWith("-custom") && a.type==="damage"))
    c.roller.d20Result=()=>({value:15,rolls:[15],mode:"normal"})
    assert.ok(c.cast(c.a))
    assert.equal(c.target.currentHP,145)
    assert.equal(c.actor.resourcesUsed,3)
    const d=await dagger()
    d.start()
    suppress(d)
    assert.ok(!d.sim.isActionAvailable(d.coat,d.state.options,d.actor))
    assert.equal(d.hit(15),5)
    assert.equal(d.actor.pools[d.pool],1)
})

check("a second dagger does not spend the first item's poison or reapply it after the shot",async()=>{
    const first=await item("dagger-of-venom")
    const spare=await item("dagger-of-venom")
    spare.id=spare._id="other"
    const c=encounter([first,spare])
    const prep=c.actor.actions.find(a=>a.srd?.key==="coat-venom" && a.sourceId===spare.id)
    const attack=c.actor.actions.find(a=>a.type==="attack" && a.sourceId===spare.id && a.tags.includes("melee"))
    c.roller.d20=()=>1
    assert.ok(c.cast(prep))
    assert.equal(c.actor.pools["uses:"+first.id],1)
    assert.equal(c.actor.pools["uses:"+spare.id],0)
    assert.equal(c.hit(12),6)
    c.sim.resolveAttackDamage(c.state,c.actor,c.target,attack,c.roller,c.roundStats,attack.attacks[0])
    assert.equal(c.target.currentHP,132)
})

check("an NPC imported special save cannot also bypass the coating through the monster hit pipeline",async()=>{
    const {imported,trial}=await import("../../tools/combat-origin-context.mjs")
    const d=await item("dagger-of-venom")
    d.system.activities.dnd5eactivity100.activation.type="special"
    const a=imported({type:"npc",id:"poisoner",items:[d],system:{attributes:{prof:3,hp:{max:50,value:50}},
        abilities:{str:{value:14,mod:2},dex:{value:14,mod:2}}}})
    const c=trial(a)
    const attacks=a.actions.filter(x=>x.type==="attack" && x.sourceId===d.id)
    assert.equal(attacks.length,2)
    assert.ok(attacks.every(x=>!x.hitSave))
    c.roller.die=()=>3
    c.roller.d20Result=()=>({value:14,rolls:[14],mode:"normal"})
    let saves=0
    c.roller.d20=()=>{saves++;return 1}
    const strike=()=>c.sim.resolveAttackDamage(c.state,a,c.target,attacks[0],c.roller,c.roundStats,attacks[0].attacks[0])
    strike()
    assert.equal(saves,0)
    assert.ok(c.cast(a.actions.find(x=>x.srd?.key==="coat-venom")))
    strike()
    assert.equal(saves,1)
})

check("a prepaid or exhausted normal action cannot coat a dagger without an available action",async()=>{
    const c=await dagger()
    c.actor.actionSlotsRemaining=0
    c.actor.turnActionSpent=true
    assert.ok(!c.cast(c.coat))
    assert.equal(c.actor.pools[c.pool],1)
    assert.equal(c.hit(14),6)
})

check("the AI values a prepared dose on that dagger once and switches back after the hit",async()=>{
    const d=await item("dagger-of-venom"),s=await item("greatsword")
    const c=encounter([d,s])
    const choose=()=>c.sim.chooseAction(c.state,c.actor)?.sourceId
    c.target.saveBonuses.con=-2
    assert.equal(choose(),s.id)
    c.cast(c.actor.actions.find(a=>a.srd?.key==="coat-venom"))
    c.actor.actionSlotsRemaining=1
    c.actor.turnActionSpent=false
    assert.equal(choose(),d.id)
    c.hit(15)
    assert.equal(choose(),s.id)
})
