import assert from "node:assert/strict"
import {check,held} from "./cast-weapon-fixture.mjs"
import {item} from "./magic-weapon-fixture.mjs"
import {effect,detach} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {spellAim} from "../../scripts/srd/aim-items.mjs"
import {dropObject,recoverObject} from "../../scripts/srd/objects.mjs"
import {suppress} from "./mobility-fixture.mjs"

async function staff(type="power",{left=2,last=10,change=()=>{},...options}={}) {
    const c=await held("staff-of-"+type,{owner:type==="power"?"wizard":"cleric",...options,change:(doc,hero)=>{
        doc.system.uses.spent=Number(doc.system.uses.max)-left
        change(doc,hero)
    }})
    const {actor,attack,sim,roller,state,target,roundStats}=c
    c.dice=[]
    roller.die=sides=>{c.dice.push(sides);return sides===20?last:3}
    roller.d20=()=>14
    c.hit=(value=14,part=attack.attacks[0])=>{
        roller.d20Result=()=>({value,rolls:[value],mode:"normal"})
        const before=target.currentHP
        sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats,part)
        return before-target.currentHP
    }
    c.missile=c.spells.find(a=>a.srd.key==="magic-missile")
    c.bonus=()=>spellAim(state,actor,c.missile??{tags:["spell"]})?.bonus||0
    return c
}

check("a staff prices a normal hit but never a miss, a second critical reaction spends only one more charge",async()=>{
    for (const [type,base,extra] of [["power",7,3],["withering",5,6]]) {
        const c=await staff(type,{viaMain:true})
        const {actor,pool,attack,hit}=c
        assert.ok(c.actions.every(a=>a.type==="attack" || a.srd?.device || a.disabled),type)
        assert.deepEqual(attack.costs,[])
        assert.equal(hit(1),0)
        assert.equal(actor.pools[pool],2)
        assert.equal(hit(),base+extra)
        assert.equal(actor.pools[pool],1)
        assert.equal(hit(20,{...attack.attacks[0],opportunity:true}),base+3+2*extra)
        assert.equal(actor.pools[pool],0)
        assert.equal(actor.resourcesUsed,2)
        assert.equal(hit(),base)
        assert.equal(actor.resourcesUsed,2)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("Withering penalizes only Strength and Constitution checks and saves for one hour on a failed magical save",async()=>{
    const c=await staff("withering"),t=c.target
    c.hit()
    const e=effect(t,"staff-of-withering")
    assert.equal(e?.remaining,600)
    for (const stat of ["str","dex","con","int","wis","cha"]) {
        const penalty=stat==="str"||stat==="con"
        assert.equal(checkMode(c,t,stat).disadvantage,penalty)
        const mode={}
        c.event({...c,actor:t},"saveMode",{mode,ability:stat})
        assert.equal(!!mode.disadvantage,penalty)
    }
    c.state.options.useAdvantage=false
    assert.ok(!checkMode(c,t,"str").disadvantage)
    c.state.options.useAdvantage=true
    e.remaining=1
    c.event(c,"start")
    assert.ok(!effect(t,"staff-of-withering"))
    t.srd={...t.srd,monster:{magicResistance:true}}
    c.roller.d20=mode=>mode.advantage?15:3
    c.hit()
    assert.ok(!effect(t,"staff-of-withering"))
})

check("three branches of the final power charge preserve the paid strike and an uncharged +2 weapon",async()=>{
    for (const last of [1,2,19,20]) {
        const c=await staff("power",{left:1,last})
        assert.equal(c.actor.AC,14)
        assert.equal(c.actor.saveBonuses.con,2)
        assert.equal(c.bonus(),2)
        assert.equal(c.hit(),10)
        assert.equal(c.dice.filter(d=>d===20).length,1)
        assert.equal(c.actor.pools[c.pool],last===20?5:0)
        assert.equal(c.actor.AC,last===1?12:14)
        assert.equal(c.actor.saveBonuses.con,last===1?0:2)
        assert.equal(c.bonus(),last===1?0:2)
        assert.equal(c.attack.attackBonus,7)
        assert.equal(c.hit(),last===20?10:7)
        assert.equal(c.dice.filter(d=>d===20).length,1)
        assert.equal(c.sim.isActionAvailable(c.missile,c.state.options,c.actor),last===20)
        if (last===1) {
            c.actor.pools[c.pool]=4
            assert.ok(!c.sim.isActionAvailable(c.missile,c.state.options,c.actor))
            assert.equal(c.hit(),7)
        }
    }
})

check("the final Cast shares the hit pool and the relic roll happens exactly once even if the staff loses its powers",async()=>{
    for (const last of [1,12,20]) {
        const c=await staff("power",{left:2,last})
        assert.equal(c.hit(),10)
        assert.equal(c.actor.pools[c.pool],1)
        assert.ok(c.cast(c.missile))
        assert.equal(c.actor.pools[c.pool],last===20?5:0)
        assert.equal(c.dice.filter(d=>d===20).length,1)
        assert.equal(c.target.currentHP,128)
        assert.equal(c.actor.resourcesUsed,2)
        assert.equal(c.actor.AC,last===1?12:14)
        assert.equal(c.actor.saveBonuses.con,last===1?0:2)
        assert.equal(c.bonus(),last===1?0:2)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("passive power is counted once on prepared totals, survives another item and does not bypass cover",async()=>{
    const c=await staff("power",{last:1,left:1,change:(doc,hero)=>{
        hero.system.attributes.ac.value=14
        hero.system.abilities.con={mod:0,save:2}
        hero.system.bonuses={rsak:{attack:"2"},msak:{attack:"2"}}
        hero._source={system:{bonuses:{rsak:{attack:"0"},msak:{attack:"0"}}}}
    }})
    const prepared={tags:["spell","rsak"],srd:{preparedAttack:true}}
    assert.equal(c.actor.AC,14)
    assert.equal(c.actor.saveBonuses.con,2)
    const aim=()=>spellAim(c.state,c.actor,prepared)
    assert.equal(aim()?.bonus||0,0)
    assert.ok(!aim()?.id)
    assert.equal(c.bonus(),2)
    c.hit()
    assert.equal(c.actor.saveBonuses.con,0)
    assert.equal(aim().bonus,-2)
    assert.equal(c.bonus(),0)
    const other=await staff("power",{extras:[await item("wand-of-the-war-mage-1")],left:1,last:1})
    assert.equal(other.bonus(),3)
    other.hit()
    assert.equal(other.bonus(),1)
})

check("identical copies cannot double passives or draw each other's charges",async()=>{
    const spare=await item("staff-of-power")
    spare.id=spare._id="copy"
    const c=await staff("power",{left:1,last:1,extras:[spare]})
    assert.equal(c.actor.AC,14)
    assert.equal(c.bonus(),2)
    c.hit()
    assert.equal(c.actor.pools[c.pool],0)
    assert.equal(c.actor.pools["uses:copy"],20)
    assert.equal(c.actor.AC,14)
    assert.equal(c.bonus(),2)
    assert.equal(c.hit(),7)
})

check("dropping the staff, recovering and field suppression recompute only the held bonuses",async()=>{
    const c=await staff()
    c.start()
    const {actor}=c
    dropObject(c,actor,actor.srd.heldObjects.find(o=>o.sourceId===c.doc.id))
    assert.equal(actor.AC,12)
    assert.equal(actor.saveBonuses.con,0)
    assert.equal(c.bonus(),0)
    c.state.srdTurn++
    recoverObject(c)
    assert.equal(actor.AC,14)
    assert.equal(c.bonus(),2)
    const field=suppress(c)
    assert.equal(actor.AC,12)
    assert.equal(actor.saveBonuses.con,0)
    assert.equal(c.hit(),5)
    assert.equal(c.bonus(),0)
    assert.equal(c.actor.pools[c.pool],2)
    detach(c,field)
    assert.equal(actor.AC,14)
    assert.equal(actor.saveBonuses.con,2)
    assert.equal(c.bonus(),2)
})

check("custom prices, changed formulas, disabled riders and insufficient qualification do not produce a free charge",async()=>{
    for (const key of ["withering","power"]) {
        const c=await staff(key,{change:i=>i.system.activities.dnd5eactivity000.consumption.targets[0].value="2"})
        assert.equal(c.attack.costs[0]?.cost,2)
        c.roller.d20Result=()=>({value:13,rolls:[13],mode:"normal"})
        c.cast(c.attack)
        assert.equal(c.actor.resourcesUsed,2)
        assert.equal(c.actor.pools[c.pool],0)
        assert.equal(c.target.currentHP,key==="power"?143:145)
        const off=await staff(key,{patch:{attuned:false}})
        assert.equal(off.hit(),5)
        assert.equal(off.actor.pools[off.pool],2)
        assert.equal(off.spells.length,0)
        const other=await staff(key,{change:doc=>Object.values(doc.system.activities).find(a=>a.type==="damage").disabled=true})
        assert.equal(other.hit(),key==="power"?7:5)
        assert.equal(other.actor.resourcesUsed,0)
        const altered=await staff(key,{change:doc=>Object.values(doc.system.activities).find(a=>a.type==="damage").damage.parts[0].number=3})
        assert.equal(altered.hit(),key==="power"?16:14)
    }
    const fighter=await staff("power",{owner:"fighter"})
    assert.equal(fighter.hit(),5)
    assert.equal(fighter.actor.resourcesUsed,0)
})

check("the Withering attunement requirement applies to non-casters and arcane wizards as well as legal classes",async()=>{
    for (const owner of ["fighter","wizard","druid","cleric","warlock"]) {
        const c=await staff("withering",{owner})
        const allowed=["druid","cleric","warlock"].includes(owner)
        assert.equal(c.hit(),allowed?11:5,owner)
        assert.equal(c.actor.resourcesUsed,Number(allowed))
        assert.equal(!!effect(c.target,"staff-of-withering"),allowed)
    }
})

check("Slow may defer the spell but not the roll at exhaustion, and cannot bill a prepaid cast twice",async()=>{
    for (const last of [1,12,20]) {
        const c=await staff("power",{left:1,last})
        c.actor.srdSlowed=true
        c.roller.d20=()=>13
        assert.ok(c.cast(c.missile))
        assert.ok(c.actor.srdDelayedSpell)
        assert.equal(c.target.currentHP,150)
        assert.equal(c.actor.resourcesUsed,1)
        assert.equal(c.dice.filter(d=>d===20).length,1)
        assert.equal(c.actor.pools[c.pool],last===20?5:0)
        assert.equal(c.actor.AC,last===1?12:14)
        c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
        assert.equal(c.target.currentHP,138)
        assert.equal(c.actor.pools[c.pool],last===20?5:0)
        assert.equal(c.actor.resourcesUsed,1)
        assert.equal(c.dice.filter(d=>d===20).length,1)
    }
})
