import assert from "node:assert/strict"
import {check,item,user,encounter} from "./magic-weapon-fixture.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {trial,opponent} from "../../tools/combat-origin-context.mjs"


check("Vicious follows the activity formula only on a natural 20, not an expanded threshold or forced critical",async()=>{
    const blade=await item("vicious-longsword")
    const {actor,hit,target}=encounter([blade])
    actor.srd.criticalThreshold=19
    assert.equal(hit(16),5)
    assert.equal(hit(19),8)
    assert.equal(hit(20),14)
    target.conditions.push({id:"paralyzed"})
    assert.equal(hit(14),8)
    const activity=Object.values(blade.system.activities).find(a=>a.type==="attack")
    activity.damage.critical.bonus="1d6 + 2"
    assert.equal(encounter([blade]).hit(20),13)
})

check("adamantine armor prevents all critical damage, even on automatic hits, only while worn",async()=>{
    const sword=await item("vicious-longsword")
    for (const equipped of [true,false]) {
        const guard=user([await item("adamantine-chain-mail",{equipped})])
        const {target,hit}=encounter([sword])
        Object.assign(target,{srd:guard.srd,AC:40})
        assert.equal(hit(20),equipped?5:14)
        target.AC=10
        target.conditions.push({id:"paralyzed"})
        assert.equal(hit(14),equipped?5:8)
    }
})

check("stealth disadvantage is determined by worn armor properties not by its category",async()=>{
    for(const [key,expected] of [["mithral-chain-mail",false],["adamantine-chain-mail",true],
        ["adamantine-breastplate",false],["chain-mail-1",true]]) {
        for (const equipped of [false,true]) {
            const ctx=trial(user([await item(key,{equipped})]))
            assert.equal(!!checkMode(ctx,ctx.actor,"dex",{skill:"ste"}).disadvantage,expected && equipped,key)
            assert.equal(!!checkMode(ctx,ctx.actor,"dex",{skill:"acr"}).disadvantage,false)
        }
    }
})

check("one magic arrow follows the paid shot, stacks with the bow and expires on a miss",async()=>{
    const bow=await item("longbow-1"),arrow=await item("arrow-2"),plain=await item("arrow-1",{magicalBonus:0,properties:[],quantity:3})
    const run=()=>encounter([bow,arrow,plain])
    const {actor,target,hit}=run()
    target.AC=18
    assert.equal(hit(10),8)
    assert.equal(hit(10),0)
    assert.equal(hit(12),6)
    assert.equal(actor.pools["quantity:"+arrow.id],0)
    assert.equal(actor.pools["quantity:"+plain.id],1)
    const other=run()
    assert.equal(other.hit(1),0)
    assert.equal(other.hit(20),9)
    assert.equal(arrow.system.quantity,1)
})

check("a magic arrow from an ordinary bow bypasses physical resistance only for that shot",async()=>{
    const bow=await item("longbow-1",{magicalBonus:0,properties:["amm","two"]})
    const {target,hit}=encounter([bow,await item("arrow-3"),await item("arrow-1",{magicalBonus:0,properties:[]})])
    target.resistances=["piercing"]
    target.srd={magicBypass:{dr:true}}
    assert.equal(hit(18),8)
    assert.equal(hit(18),2)
})

check("a flat 1 on a standard SRD blowgun still receives the Dexterity bonus, an authored total does not",async()=>{
    const base=await item("blowgun-1")
    const ammo={id:"needle",type:"consumable",system:{type:{value:"ammo",subtype:"blowgunNeedle"},quantity:2}}
    assert.equal(encounter([base,ammo]).hit(13),4)
    base.system.damage.base.bonus="8"
    assert.equal(encounter([base,ammo]).hit(13),9)
})

check("aiming uses the next stack's actual bypass without consuming ammunition for forecasts",async()=>{
    const {a,actor,target,state,sim,hit}=encounter([await item("shortbow"),await item("arrow-3"),
        await item("arrow-1",{magicalBonus:0,properties:[],quantity:4})])
    target.AC=11
    target.position.x=6
    target.immunities=["piercing"]
    target.srd={magicBypass:{di:true}}
    const easier=opponent("ordinary",7)
    easier.AC=16
    state.combatants.push(easier)
    const first=actor.pools[a.srd.ammunition[0].key]
    for(let i=0;i<3;i++) assert.equal(sim.chooseTargets(state,actor,a)[0]?.id,target.id)
    assert.equal(actor.pools[a.srd.ammunition[0].key],first)
    assert.equal(hit(1),0)
    assert.equal(sim.chooseTargets(state,actor,a)[0]?.id,easier.id)
    assert.equal(actor.resourcesUsed,1)
})

check("a thrown Vicious dagger keeps its own natural 20 formula at 15 feet",async()=>{
    const blade=await item("vicious-dagger",{quantity:2})
    const {a,hit,actor}=encounter([blade],true)
    assert.equal(a.srd.throwRange,undefined)
    assert.equal(a.srd.normalRange,20)
    actor.srd.criticalThreshold=19
    assert.equal(hit(19),8)
    assert.equal(hit(20),14)
})

check("Champion's expanded weapon critical automatically hits before AC reactions and armor can suppress the extra damage",async()=>{
    const sword=await item("vicious-longsword")
    for(const threshold of [18,19]) {
        const c=encounter([sword])
        c.actor.srd.criticalThreshold=threshold
        c.target.AC=50
        assert.equal(c.hit(threshold-1),0)
        assert.equal(c.hit(threshold),8)
        c.target.AC=threshold+5
        c.sim.tryShieldReaction=()=>assert.fail("a raised AC cannot stop this hit")
        assert.equal(c.hit(threshold),8)
        c.target.srd={stopCritical:true}
        c.target.AC=50
        assert.equal(c.hit(threshold),5)
        c.state.options.useCriticalHits=false
        assert.equal(c.hit(threshold),0)
        assert.equal(c.hit(20),5)
        c.state.options.useCriticalHits=true
        c.a.tags=["spell","msak"]
        c.a.attacks[0].tags=["spell","msak"]
        assert.equal(c.hit(threshold),0)
    }
})

check("a standard +3 weapon loses exactly its hit and damage bonus inside antimagic and recovers on exit",async()=>{
    for (const [key,ammo] of [["longsword-3"],["longbow-3","arrow"],["longbow-3","arrow-1"],["longbow","arrow-1"]]) {
        const weapon=await item(key)
        const stack=ammo && await item(ammo,{quantity:10})
        const {a,state,actor,target,hit}=encounter(stack?[weapon,stack]:[weapon],!!ammo)
        const source=JSON.stringify(a), hp=target.currentHP
        const plus=Number(weapon.system.magicalBonus||0)+Number(stack?.system?.magicalBonus||0)
        target.AC=16
        assert.equal(hit(10),5+plus,key)
        for(const holder of [actor,target]) {
            state.srdAntimagic=new Set([{actor:holder,zone:{radius:5}}])
            assert.equal(hit(10),0,key+" attack")
            assert.equal(hit(12),5,key+" base")
            target.immunities=["slashing","piercing"]
            target.srd={magicBypass:{di:true}}
            assert.equal(hit(12),0,key+" mundane")
            state.srdAntimagic.clear()
            assert.equal(hit(10),5+plus,key+" magic")
            target.immunities=[]
        }
        assert.equal(hp-target.currentHP,10+3*(5+plus))
        assert.equal(JSON.stringify(a),source)
        if(stack) assert.equal(actor.pools["quantity:"+stack.id],1,key)
    }
})

check("the system can suppress a +3 weapon before import, including the magic bypass tag",async()=>{
    const {a,target,hit}=encounter([await item("longsword-3",{magicAvailable:false})])
    assert.equal(a.tags.includes("magicWeapon"),false)
    target.AC=16
    assert.equal(hit(10),0)
    assert.equal(hit(12),5)
    target.immunities=["slashing"]
    target.srd={magicBypass:{di:true}}
    assert.equal(hit(12),0)
})

check("antimagic preserves authored attack and damage independently of a +3 item",async()=>{
    for(const [flat,includeBase] of [[true,false],[true,true],[false,false]]) {
        const w=await item("longsword-3")
        const a=Object.values(w.system.activities).find(v=>v.type==="attack")
        if(flat) Object.assign(a.attack,{flat:true,bonus:"10"})
        if(!includeBase) Object.assign(a.damage,{includeBase:false,parts:[{formula:"8",types:["slashing"]}]})
        const {target,state,actor,hit}=encounter([w])
        target.AC=flat ? 20 : 18
        assert.equal(hit(10),8)
        state.srdAntimagic=new Set([{actor,zone:{radius:5}}])
        assert.equal(hit(10),flat?(includeBase?5:8):0,"fixed attack")
        assert.equal(hit(15),includeBase?5:8,"custom damage")
        target.srd={magicBypass:{di:true}}
        target.immunities=["slashing"]
        assert.equal(hit(15),0)
        state.srdAntimagic.clear()
        assert.equal(hit(10),8)
    }
})

check("antimagic removes weapon and arrow bonuses from their own parts after changing a damage type",async()=>{
    for (const extra of [false,true]) {
        const w=await item("longbow-3")
        w.system.damage.base.types=["fire"]
        const a=Object.values(w.system.activities).find(v=>v.type==="attack")
        if(extra) a.damage.parts=[{formula:"2",types:["piercing"]}]
        const ammo=await item("arrow-1",{quantity:8})
        const {state,actor,target,hit}=encounter([w,ammo],true)
        const before=JSON.stringify(w)
        target.AC=16
        assert.equal(hit(10),9+(extra?2:0))
        state.srdAntimagic=new Set([{actor:target,zone:{radius:5}}])
        assert.equal(hit(12),5+(extra?2:0))
        target.immunities=["fire"]
        assert.equal(hit(12),extra?2:0)
        target.immunities=["piercing"]
        assert.equal(hit(12),5)
        state.srdAntimagic.clear()
        assert.equal(hit(12),extra?8:9)
        assert.equal(JSON.stringify(w),before)
        assert.equal(actor.pools["quantity:"+ammo.id],3)
    }
})
