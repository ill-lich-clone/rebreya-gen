import assert from "node:assert/strict"
import {held,check} from "./cast-weapon-fixture.mjs"

const gear=[
    ["staff-of-charming",3,2],["staff-of-healing",3,3],["staff-of-swarming-insects",2,2],
    ["staff-of-the-woodlands",8,5],["staff-of-power",9,9],["staff-of-the-magi",19,16],
    ["staff-of-fire",3,3],["trident-of-fish-command",1,1],["staff-of-frost",4,4]
]
const eligible=key=>["staff-of-power","staff-of-the-magi"].includes(key)?"wizard":"druid"
const source=a=>a.sourceId+"-"

check("all 52 original Cast rows on nine weapons have at most one legal action and no other use of their id",async()=>{
    let total=0,legal=0
    for (const [key,count,supported] of gear) {
        const c=await held(key,{owner:eligible(key)})
        const rows=Object.values(c.doc.system.activities)
        const castIds=new Set(rows.filter(a=>a.type==="cast").map(a=>c.doc.id+"-"+a._id))
        const actions=c.actions.filter(a=>castIds.has(a.id))
        assert.equal(castIds.size,count,key)
        total+=count
        assert.equal(c.spells.length,supported,key)
        legal+=supported
        assert.equal(actions.length,supported,key)
        assert.ok(actions.every(a=>a.srd?.device && a.type==="srd"))
        assert.equal(new Set(actions.map(a=>a.id)).size,supported)
        for (const spell of actions) {
            const activity=c.doc.system.activities[spell.id.slice(source(spell).length)]
            const cost=activity.consumption.targets.find(t=>t.type==="itemUses")
            if (cost) assert.equal(spell.costs.find(p=>p.key===c.pool)?.cost,Number(cost.value),spell.name)
        }
        assert.equal(JSON.stringify(c.hero),c.source)
    }
    assert.equal(total,52)
    assert.equal(legal,45)
})

check("an ineligible class never sees Cast as a melee attack and cannot use attuned staff magic",async()=>{
    for (const [key] of gear) {
        const c=await held(key,{owner:"fighter"})
        const trident=key.startsWith("trident")
        assert.equal(c.spells.length,trident?1:0,key)
        assert.equal(c.attacks.length,trident?2:1,key)
        assert.equal(c.attack.attackBonus,5,key)
        assert.equal(c.attack.costs.length,0,key)
        assert.ok(!c.attack.tags.includes("magicWeapon") || trident)
        assert.equal(c.actor.AC,12,key)
        assert.equal(c.actor.saveBonuses.con,0,key)
    }
})

check("primary staff and trident attacks are usable for free at zero charges, including through Main",async()=>{
    for (const [key] of gear) {
        const c=await held(key,{owner:eligible(key),viaMain:true,change:i=>{i.system.uses.spent=Number(i.system.uses.max)}})
        assert.ok(c.attack,key)
        assert.equal(c.attacks.length,key.startsWith("trident")?2:1,key)
        assert.equal(c.actor.pools[c.pool]||0,0)
        assert.ok(c.sim.isActionAvailable(c.attack,c.state.options,c.actor),key)
        assert.ok(c.spells.every(a=>!a.costs.length || !c.sim.isActionAvailable(a,c.state.options,c.actor)),key)
        const bonus=Number(c.doc.system.magicalBonus)||0
        c.roller.d20Result=()=>({value:15,rolls:[15],mode:"normal"})
        c.roller.die=()=>3
        assert.ok(c.cast(c.attack),key)
        assert.equal(150-c.target.currentHP,5+bonus,key)
        assert.equal(c.actor.resourcesUsed,0)
        assert.equal(c.actor.actionSlotsRemaining,0)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("no fallback for switched off attacks or altered items, keep additional prices and authored activities",async()=>{
    const disabled=await held("staff-of-fire",{change:i=>Object.values(i.system.activities).find(a=>a.type==="attack").disabled=true})
    assert.equal(disabled.attacks.length,0)
    const changed=await held("staff-of-fire",{change:i=>{
        Object.assign(i.system.damage.base,{number:2,denomination:8,types:["cold"]})
    }})
    assert.match(changed.attack.damageFormula,/2d8/)
    assert.equal(changed.attack.damageParts[0].type,"cold")
    const separate=await held("staff-of-the-woodlands",{owner:"druid",change:i=>{
        const list=i.system.activities
        const a=list.dnd5eactivity000
        a.consumption.targets[0].value="2"
        list.own={...structuredClone(a),_id:"own",name:"Авторская атака"}
    }})
    assert.equal(separate.attacks.length,2)
    assert.ok(separate.attacks.every(a=>a.costs[0]?.cost===2))
    const custom=await held("staff-of-fire",{change:i=>{delete i._stats;i._id=i.id="other"}})
    assert.equal(custom.attacks.length,0)
    const dormant=await held("staff-of-power",{patch:{magicAvailable:false}})
    assert.equal(dormant.attacks.length,1)
    assert.equal(dormant.spells.length,0)
    assert.equal(dormant.attack.attackBonus,5)
})
