import assert from "node:assert/strict"
import {check,item} from "./device-fixture.mjs"
import {imported,trial} from "../../tools/combat-origin-context.mjs"
import {detach,srdAllowed} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {transform} from "../../scripts/srd/forms.mjs"

function wearer(gear,profs=[],type="character",rules="2014",identifier="wizard") {
    const equipment=gear.map(x=>typeof x==="string"?item(x):x)
    for (const i of equipment) i.id="gear-"+i.id
    const items=[...equipment,item("dagger"),item("fire-bolt","spells"),item("healing-word","spells"),
        item("shield","spells"),item("wand-of-magic-missiles"),{type:"class",id:"class",system:{identifier,levels:5}}]
    const source={id:"hero",name:"hero",type,items,system:{
        source:{rules},traits:profs===null?{}:{armorProf:{value:profs}},
        attributes:{prof:3,hp:{value:30,max:30},ac:{calc:"default"},spellcasting:"int"},
        abilities:{dex:{value:18,mod:4},int:{value:18,mod:4}},spells:{spell1:{value:3,max:3}}}}
    const before=structuredClone(source)
    const a=imported(source)
    assert.deepEqual(source,before)
    return a
}
const allowed=a=>srdAllowed(a,{tags:["spell"]})
const gear=(patch,key="leather-armor")=>{
    const i=item(key)
    Object.assign(i.system,patch)
    return i
}

check("2014 armor follows actual category, baseItem or explicit item permission, including prepared Actors",()=>{
    for(const [key,proficiency,base] of [["leather-armor","lgt","leather"],["hide-armor","med","hide"],
        ["chain-mail","hvy","chainmail"],["shield","shl","shield"]]) {
        assert.equal(allowed(wearer([key])),false,key)
        for(const traits of [[proficiency],new Set([base]),["all"],null]) assert.ok(allowed(wearer([key],traits)),key)
        for(const patch of [{proficient:1},{proficient:true},{proficiencyMultiplier:1},{equipped:false},
            {quantity:0},{source:{rules:"2024"}}]) assert.ok(allowed(wearer([gear(patch,key)])),key)
        for(const patch of [{proficient:0},{proficient:false},{proficiencyMultiplier:0}])
            assert.equal(allowed(wearer([gear(patch,key)],[proficiency])),false,key)
    }
    assert.ok(allowed(wearer(["cloak-of-protection"])))
    assert.ok(allowed(wearer(["shield"],[],"npc")))
    assert.ok(allowed(wearer(["shield"],[],"character","2024")))
    assert.ok(allowed(wearer(["elven-chain"])))
    assert.equal(wearer(["elven-chain"]).AC,16)
    assert.equal(wearer(["glamoured-studded-leather"]).AC,17)
    assert.equal(allowed(wearer(["glamoured-studded-leather"])),false)
})

check("untrained gear prevents casts before paying actions, slots, reactions or charges but not fighting",()=>{
    const a=wearer(["shield"]),{sim,state,roller,roundStats,cast}=trial(a)
    const spells=a.actions.filter(x=>x.tags.includes("spell"))
    assert.deepEqual(spells.map(x=>x.sourceId).sort(),["fire-bolt","healing-word","shield","wand-of-magic-missiles"])
    const before=structuredClone([a.spellSlots,a.pools,a.resourcesUsed])
    for(const x of spells) {
        assert.ok(!sim.isActionAvailable(x,state.options,a),x.name)
        assert.equal(cast(x),false)
    }
    assert.equal(sim.tryShieldReaction(state,a,a.AC,roller,roundStats),false)
    assert.deepEqual([a.spellSlots,a.pools,a.resourcesUsed],before)
    assert.ok(a.reactionAvailable && !a.bonusSpent && a.actionSlotsRemaining===1)
    assert.ok(sim.isActionAvailable(a.actions.find(x=>x.sourceId==="dagger"),state.options,a))
    assert.ok(srdAllowed(a,{tags:["spell"],srd:{follow:true}}))
    assert.ok(srdAllowed(a,{tags:["reaction"],consumesSpellSlot:true}))
    assert.ok(srdAllowed(a,{tags:["magicItem"]}))
    a.srd.carriesShield=false
    assert.ok(spells.every(x=>sim.isActionAvailable(x,state.options,a)))
    assert.equal(sim.tryShieldReaction(state,a,a.AC,roller,roundStats),true)
    assert.equal(a.spellSlots[1].value,2)
    for(const prof of [[],["shl"],["lgt"],["shl","lgt"]]) {
        const both=wearer(["shield","leather-armor"],prof)
        assert.equal(allowed(both),prof.length===2)
        both.srd.carriesShield=false
        assert.equal(allowed(both),prof.includes("lgt"))
    }
})

check("an activation with an unknown spell outcome is rejected before the Wand of Wonder spends a charge",()=>{
    for (const equipped of [true,false]) {
        const a=wearer([gear({equipped}),item("wand-of-wonder")])
        const c=trial(a),action=a.actions.find(x=>x.srd?.key==="wand-of-wonder")
        assert.ok(action)
        assert.equal(c.sim.isActionAvailable(action,c.state.options,a),!equipped)
        if (!equipped) continue
        const pools=structuredClone(a.pools)
        c.roller.die=()=>assert.fail("should not roll for a paid outcome")
        assert.equal(c.cast(action),false)
        assert.deepEqual(a.pools,pools)
        assert.equal(a.actionSlotsRemaining,1)
    }
})

check("only Str and Dex attacks, checks, initiative and saves take armor disadvantage including AI estimates",()=>{
    const a=wearer(["leather-armor"]),c=trial(a),{sim,state,target,roller,roundStats}=c
    const attack=a.actions.find(x=>x.sourceId==="dagger" && x.tags.includes("melee"))
    const modes=[]
    state.options.useInitiative=true
    sim.rollInitiative(state,{d20:m=>{modes.push(m);return 10}})
    assert.ok(modes[0].disadvantage && !modes[1].disadvantage)
    const chance=x=>sim.estimatedAttackChance(state,a,target,x,false)
    for (const enabled of [true,false]) {
        state.options.useAdvantage=enabled
        const control=chance({...attack,tags:["int"]})
        assert.ok(control>0 && control<1)
        for (const ability of ["str","dex","con","int","wis","cha"]) {
            const penalty=enabled && ["str","dex"].includes(ability)
            assert.equal(!!checkMode(c,a,ability).disadvantage,penalty,ability)
            assert.equal(sim.saveRollMode(a,ability,state).disadvantage,penalty,ability)
            assert.ok(Math.abs(chance({...attack,tags:[ability]})-(penalty?control**2:control))<1e-7,ability)
            let mode
            roller.d20Result=m=>{mode=m;return {value:1,rolls:[1],mode:"normal"}}
            sim.resolveAttackDamage(state,a,target,attack,roller,roundStats,{...attack.attacks[0],tags:["melee",ability]})
            assert.equal(mode?.disadvantage,penalty,ability)
        }
        assert.ok(!allowed(a))
    }
})

check("merged equipment loses armor penalties in beast form, then restores them",()=>{
    const a=wearer(["shield","leather-armor"],[], "character","2014","druid"),c=trial(a)
    c.key="wild-shape"
    c.action={name:c.key,id:c.key,srd:{key:c.key}}
    assert.ok(!allowed(a))
    assert.ok(transform(c,a))
    assert.ok(!checkMode(c,a,"dex").disadvantage)
    detach(c,a.srdEffects.find(e=>e.form))
    assert.ok(checkMode(c,a,"dex").disadvantage && !allowed(a))
})
