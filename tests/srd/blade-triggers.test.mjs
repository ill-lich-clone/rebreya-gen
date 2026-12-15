import assert from "node:assert/strict"
import {check,item,user,encounter} from "./magic-weapon-fixture.mjs"
import {main} from "./reaction-fixture.mjs"
import {strikeObject} from "../../scripts/srd/structures.mjs"

const families="longsword-of-life-stealing longsword-of-sharpness greatsword-of-life-stealing greatsword-of-sharpness rapier-of-life-stealing shortsword-of-life-stealing scimitar-of-life-stealing scimitar-of-sharpness".split(" ")
const life="longsword-of-life-stealing",sharp="longsword-of-sharpness"
const bonus=d=>Object.values(d.system.activities).find(a=>a.type==="damage")
const attackParts=a=>a.actions.filter(x=>x.executable&&!x.disabled)

check("all eight real secondary rolls follow one primary hit, never a standalone AI choice",async()=>{
    for (const key of families) {
        const blade=await item(key)
        const before=structuredClone(blade)
        const c=encounter([blade])
        assert.deepEqual(attackParts(c.actor).map(a=>a.type),["attack"],key)
        assert.ok(c.sim.chooseAction(c.state,c.actor)===c.a)
        c.target.AC=100
        c.roller.d20Result=()=>({value:1,rolls:[1]})
        assert.ok(c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats))
        assert.equal(c.target.currentHP,c.target.maxHP)
        assert.equal(c.actor.tempHP,0)
        assert.deepEqual(blade,before)
        const hit=encounter([blade])
        const plain=encounter([await item(key,{attuned:false})])
        assert.equal(hit.hit(20)-plain.hit(20),key.endsWith("-stealing")?9:12,key)
        assert.equal(hit.actor.tempHP,key.endsWith("-stealing")?9:0)
    }
})

check("only the source pair links, Main translations and other authored rolls keep their exact formulas",async()=>{
    const blade=await item(life)
    main(blade)
    blade.name="Перевод"
    blade.system.identifier="variant"
    const a=bonus(blade)
    a.damage.parts[0].custom={enabled:true,formula:"1d4 + 7"}
    const extra=structuredClone(a)
    extra._id="myExtraActivity1"
    extra.activation.type="action"
    extra.damage.parts[0].custom.formula="1d6 + 16"
    blade.system.activities[extra._id]=extra
    const c=encounter([blade])
    const actions=attackParts(c.actor)
    assert.equal(actions.length,2)
    assert.ok(actions.some(x=>x.id.endsWith(extra._id) && x.damageFormula.includes("16")))
    assert.equal(c.hit(20),18)
    assert.equal(c.actor.tempHP,10)
    for (const change of [g=>g._stats.compendiumSource="Item.broken",g=>g.system.source.rules="2024",
        g=>bonus(g)._id="authorednotstock"]) {
        const other=await item(life)
        change(other)
        const actor=user([other])
        assert.ok(attackParts(actor).some(a=>a.type==="damage"))
        assert.ok(!actor.actions.some(a=>a.srd?.weaponEffect))
    }
})

check("inactive and damaged effects cannot become free damage or a second active roll",async()=>{
    for (const change of [g=>g.system.attuned=false,g=>g.system.magicAvailable=false,g=>g.system.identified=false,
        g=>bonus(g).disabled=true,g=>{bonus(g).disabled=true;bonus(g).uses={max:"1",spent:0}},
        g=>bonus(g).damage.parts[0].custom={enabled:true,formula:"@other.invalid"},
        g=>bonus(g).damage.parts.length=0]) {
        const blade=await item(life)
        change(blade)
        const c=encounter([blade])
        assert.deepEqual(attackParts(c.actor).map(a=>a.type),["attack"])
        assert.equal(c.hit(20),8,change.toString())
        assert.equal(c.actor.tempHP,0)
    }
})

check("natural twenties are distinct from automatic and expanded criticals and roll the secondary formula once",async()=>{
    for (const key of [life,sharp]) {
        const c=encounter([await item(key)])
        c.actor.srd.criticalThreshold=19
        const extra=key===life?9:12
        assert.equal(c.hit(18),5)
        assert.equal(c.hit(19),8)
        c.target.conditions.push({id:"paralyzed"})
        assert.equal(c.hit(14),8)
        assert.equal(c.actor.tempHP,0)
        assert.equal(c.hit(20),8+extra)
        c.target.srd={stopCritical:true}
        assert.equal(c.hit(20),5+extra)
        c.target.srd={}
        c.state.options.useCriticalHits=false
        assert.equal(c.hit(20),5+extra)
    }
})

check("life stealing credits only its own final necrotic part and never stacks temporary hit points",async()=>{
    for (const [traits,amount] of [[{},9],[{creatureType:"undead"},0],[{srd:{kind:"construct"}},0],
        [{immunities:["necrotic"]},0],[{resistances:["necrotic"]},4],[{vulnerabilities:["necrotic"]},18]]) {
        const c=encounter([await item(life)])
        Object.assign(c.target,traits)
        c.a.attacks[0].damageParts.push({type:"fire",formula:"6"})
        const damage=c.hit(20)
        assert.equal(damage,8+6+amount)
        assert.equal(c.actor.tempHP,amount)
        c.actor.tempHP=28
        c.actor.temporaryHPSource="better"
        c.hit(20)
        assert.equal(c.actor.tempHP,28)
        assert.equal(c.actor.temporaryHPSource,"better")
        if(traits.immunities) {
            c.state.options.useResistances=false
            c.actor.tempHP=0
            assert.equal(c.hit(20),23)
            assert.equal(c.actor.tempHP,9)
        }
    }
})

check("sharpness maximizes the weapon dice only on a struck object, no life drain from scenery",async()=>{
    for(const [key,attuned,roll,expected] of [[sharp,true,15,10],[sharp,true,20,18],[sharp,false,15,5],[life,true,20,8]]) {
        const c=encounter([await item(key,{attuned})])
        c.roller.d20=()=>roll
        const obj={AC:1,hp:90,position:c.target.position}
        c.a.attacks[0].damageParts.push({type:"fire",formula:"1d6"})
        let strikes=0
        assert.ok(strikeObject(c,c.a,obj,obj,parts=>{
            strikes++
            assert.deepEqual(parts.map(p=>p.amount),[expected,roll===20?6:3])
        }))
        assert.equal(strikes,1)
        assert.equal(c.actor.tempHP,0)
    }
})

check("one combined attack uses one concentration save and preserves temporary HP against weaker bonuses",async()=>{
    const c=encounter([await item(life)])
    const calls=[]
    c.target.concentration={id:"spell"}
    c.sim.rollConcentration=(state,target,damage)=>calls.push([target.id,damage])
    assert.equal(c.hit(20),17)
    assert.deepEqual(calls,[[c.target.id,17]])
})

check("AI compares the chance of rolling 20 instead of assuming a free rider or no effect at all",async()=>{
    const lifeBlade=await item(life)
    const c=encounter([await item("longsword"),lifeBlade])
    const normal=c.actor.actions.find(a=>a.sourceId!==lifeBlade.id && a.type==="attack")
    const special=c.actor.actions.find(a=>a.sourceId===lifeBlade.id && a.type==="attack")
    c.actor.actions=[normal,special]
    assert.ok(normal && special)
    assert.equal(normal.damageFormula,special.damageFormula)
    c.state.rng=()=>{throw Error("score must not roll")}
    assert.ok(c.sim.chooseAction(c.state,c.actor)===special)
    c.target.creatureType="undead"
    assert.ok(c.sim.chooseAction(c.state,c.actor)===normal)
})

check("a disabled primary cannot be recreated by legacy fallback, and a disabled custom weapon roll stays off",async()=>{
    const blade=await item(sharp)
    const a=bonus(blade)
    const custom=structuredClone(a)
    custom._id="extra1"
    custom.activation.type="action"
    custom.disabled=true
    blade.system.activities.extra1=custom
    assert.deepEqual(attackParts(user([blade])).map(a=>a.type),["attack"])
    blade.system.activities.dnd5eactivity000.disabled=true
    assert.equal(attackParts(user([blade])).filter(a=>a.sourceId===blade.id).length,0)
    custom.disabled=false
    assert.equal(attackParts(user([blade])).filter(a=>a.sourceId===blade.id).length,1)
    assert.ok(attackParts(user([blade])).some(a=>a.id.endsWith("extra1")))
})
