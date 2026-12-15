import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {encounter} from "./monster-duel.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {CombatantModel} from "../../scripts/combat-simulator.mjs"
import {instantiate,profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {describeSrdItem,srdAllowed,srdActionScore,resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"
import {has,effect} from "../../scripts/srd/core.mjs"
import {project} from "../../tools/compile-summons.mjs"
import {prepare} from "./summon-fixture.mjs"
import {item,setup} from "./duel.mjs"

const pack={skip:!existsSync(packDirectory)}
const cast=(actor,key)=>actor.actions.find(a=>a.srd?.key===key)
const available=(sim,state,actor,action)=>sim.isActionAvailable(action,state.options,actor)
const spawn=key=>instantiate(CombatantModel,profileFor(key),key,"enemy")

test("legacy references still require the exact 2014 spell source",()=>{
    const spell=item("sleep")
    const uuid=spell._stats.compendiumSource
    const legacy=uuid.replace(".Item.",".")
    const row=link=>describeSrdItem({...spell,_stats:{compendiumSource:link}})
    assert.equal(row(legacy)?.uuid,uuid)
    assert.equal(row(legacy.replace(".spells.",".spells24.")),null)
    assert.equal(row(legacy.replace(".dnd5e.",".other.")),null)
    assert.equal(row(legacy.replace(".spells.",".spells.Actor.")),null)
    spell.system.source.rules="2024"
    assert.equal(row(legacy),null)
    const feat=item("action-surge")
    feat._stats.compendiumSource=feat._stats.compendiumSource.replace(".Item.",".")
    assert.equal(describeSrdItem(feat),null)
})

test("two summoned mephits cast Sleep independently without a slot",()=>{
    const c=prepare("conjure-minor-elementals",{slot:4,profile:"dust-mephit",count:2})
    assert.ok(c.finish())
    const [one,two]=c.party()
    assert.equal(c.party().length,2)
    c.target.currentHP=4
    const sleep=cast(one,"sleep")
    assert.ok(sleep?.executable)
    assert.equal(sleep.consumesSpellSlot,false)
    assert.equal(sleep.atWill,false)
    assert.equal(sleep.srd.vocal,true)
    assert.equal(sleep.srd.somatic,true)
    assert.equal(sleep.srd.material,false)
    assert.equal(sleep.srd.wizardSpell,false)
    assert.equal(sleep.costs.length,1)
    const charge=sleep.costs[0].key
    assert.equal(one.pools[charge],1)
    const preview=()=>srdActionScore({...c,actor:one,action:sleep})
    assert.equal(preview(),0,"do not also send a nearby mephit to sleep")
    one.position={x:9,y:2}
    two.position={x:10,y:2}
    assert.ok(preview()>0)
    assert.ok(c.sim.resolveTurnAction(c.state,one,sleep,c.roller,c.roundStats))
    assert.ok(has(c.target,"unconscious"))
    assert.equal(one.pools[charge],0)
    assert.ok(!available(c.sim,c.state,one,sleep))
    assert.equal(two.pools[charge],1)
    assert.ok(available(c.sim,c.state,two,cast(two,"sleep")))
    assert.equal(spawn("dust-mephit").pools[charge],1)
})

test("a unicorn needs no components, a couatl only its voice, and a dryad's DC and daily limits survive compilation",()=>{
    const unicorn=spawn("unicorn"),couatl=spawn("couatl"),dryad=spawn("dryad")
    const free=cast(unicorn,"entangle"),restore=cast(couatl,"greater-restoration"),bind=cast(dryad,"entangle")
    assert.ok(free && restore && bind)
    assert.deepEqual([free.srd.vocal,free.srd.somatic,free.srd.material],[false,false,false])
    assert.deepEqual([restore.srd.vocal,restore.srd.somatic,restore.srd.material,restore.srd.requiredMaterial],[true,false,false,false])
    assert.equal(restore.costs.length,1)
    unicorn.srdSilenced=couatl.srdSilenced=dryad.srdSilenced=true
    assert.ok(srdAllowed(unicorn,free))
    assert.ok(!srdAllowed(couatl,restore))
    assert.ok(!srdAllowed(dryad,bind))
    assert.equal(bind.saveDC,14)
    assert.equal(bind.costs[0].remaining,3)
    assert.ok(!bind.requiresSpellSlot)
    const shield=cast(couatl,"shield"),bless=cast(couatl,"bless")
    for (const a of [shield,bless]) {
        assert.ok(a?.executable)
        assert.equal(a.costs.length,1)
        assert.equal(a.costs[0].remaining,3)
        assert.equal(a.consumesSpellSlot,false)
    }
    assert.equal(shield.actionSlot,"reaction")
    assert.equal(bless.actionSlot,"action")
    assert.ok(!cast(couatl,"dream"))
    const wave=cast(spawn("djinni"),"thunderwave")
    assert.equal(wave.saveDC,17)
    assert.ok(wave.atWill && !wave.consumesSpellSlot && !wave.costs.length)
})

test("a true legacy NPC grant respects explicit mode, remaining uses, configured cost and source",pack,async()=>{
    const {monsters}=await readPacks(["monsters"])
    const m=structuredClone(monsters.find(m=>m.system.identifier==="dust-mephit"))
    const sleep=m.items.find(i=>i.system.identifier==="sleep")
    const {sim,state}=setup([])
    sleep.name="Сон"
    sleep.system.uses.spent=1
    let caster=project(m),a=cast(caster,"sleep")
    assert.ok(a && !a.requiresSpellSlot)
    assert.ok(!available(sim,state,caster,a))
    sleep.system.uses={max:"3",spent:1}
    const activity=Object.values(sleep.system.activities)[0]
    activity.consumption.targets[0].value="2"
    a=cast(project(m),"sleep")
    assert.deepEqual(a.costs.map(c=>[c.remaining,c.cost]),[[2,2]])
    m._stats={compendiumSource:"Compendium.other.monsters.Actor."+m._id}
    assert.equal(cast(project(m),"sleep").srd.material,true)
    sleep.system.method="prepared"
    assert.equal(cast(project(m),"sleep").requiresSpellSlot,true)
    const wizard=project(monsters.find(m=>m.system.identifier==="mage"))
    assert.equal(cast(wizard,"fireball").consumesSpellSlot,true)
})

test("a depleted foreign reaction cannot grant a free Shield or suppress the actual grant",pack,async()=>{
    const {monsters}=await readPacks(["monsters"])
    const npc=structuredClone(monsters.find(m=>m.system.identifier==="couatl"))
    const copy=npc.items.find(i=>i.system.identifier==="shield")
    const original=structuredClone(copy)
    copy._stats.compendiumSource="Compendium.other.spells.Item."+copy._id
    copy._id="foreign000000000"
    copy.system.uses.spent=3
    const {sim}=setup([])
    assert.ok(!sim.findReactionAction([project(npc)],"shield"))
    original.name="Заслон"
    original.system.identifier="translated"
    npc.items.push(original)
    const model=project(npc)
    const action=sim.findReactionAction([model],"shield")?.action
    assert.equal(action?.sourceId,original._id)
    assert.equal(action.srd.key,"shield")
    assert.equal(action.costs[0].remaining,3)
    assert.equal(model.actions.filter(a=>a.sourceId===original._id).length,1)
})

test("an imperceptible innate casting does not disclose the caster or allow Counterspell",async()=>{
    const {verticalScene}=await import("./vertical-scene.mjs")
    for (const kind of ["unicorn","dryad"]) for (const hidden of [false,true]) {
        const c=verticalScene([],{enemy:["counterspell"]})
        const castBy=spawn(kind)
        const a=cast(castBy,"entangle")
        c.actor.actions=[a]
        c.actor.pools=castBy.pools
        c.actor.hidden=c.actor.sneaking=hidden
        c.actor.actionSlotsRemaining=1
        assert.ok(c.sim.resolveTurnAction(c.state,c.actor,a,c.roller,c.roundStats))
        assert.equal(c.target.reactionAvailable,kind==="unicorn",kind)
        assert.equal(c.target.spellSlots[3].value,kind==="unicorn"?2:1,kind)
        assert.equal(c.actor.hidden,kind==="unicorn" && hidden)
        assert.equal(c.actor.sneaking,kind==="unicorn" && hidden)
    }
})

test("legacy Spiritual Weapon costs one bonus and a slot, keeps the caster modifier and repeats for free",pack,async()=>{
    for (const [name,slot,mod] of [["Priest",2,3],["Cult Fanatic",2,1],["Priest",3,3],["Mummy Lord",4,4]]) {
        const ctx=await encounter(name,"Spiritual Weapon")
        const {actor,state,sim,action,target,roller}=ctx
        const key="spiritual-weapon"
        assert.equal(action?.srd?.key,key,name)
        assert.equal(actor.actions.filter(a=>a.sourceId===action.sourceId).length,1)
        assert.ok(action.executable && !action.disabled && action.requiresSpellSlot)
        assert.equal(action.actionSlot,"bonus")
        assert.equal(action.damageType,"force")
        assert.equal(action.srd.castMod,mod)
        actor.actionSlotsRemaining=1
        for (let i=2;i<slot;i++) actor.spellSlots[i].value=0
        const initial=structuredClone(actor.spellSlots)
        assert.ok(available(sim,state,actor,action))
        const hp=target.currentHP
        target.position.x=9
        roller.d20Result=()=>({value:17,rolls:[17],mode:"normal"})
        const damage=Math.floor(slot/2)*2+mod
        assert.ok(resolveSrdAction(ctx))
        assert.equal(hp-target.currentHP,damage)
        assert.ok(actor.bonusSpent)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(!actor.concentration)
        const entry=effect(actor,key)
        assert.ok(entry?.position && entry.position.x>=8)
        initial[slot].value--
        assert.deepEqual(actor.spellSlots,initial)
        const follow=actor.actions.find(a=>a.srd?.key===key && a.srd.follow)
        assert.equal(follow?.actionSlot,"bonus")
        assert.ok(!available(sim,state,actor,follow))
        actor.bonusSpent=false
        actor.turnSpellCast={}
        state.srdTurn++
        state.round++
        srdEvent(ctx,"start")
        target.position.x+=3
        assert.ok(resolveSrdAction({...ctx,action:follow}))
        assert.ok(actor.bonusSpent)
        assert.equal(hp-target.currentHP,2*damage)
        assert.deepEqual(actor.spellSlots,initial)
    }
})

test("only the original 2014 legacy activity may replace a custom NPC attack",pack,async()=>{
    const raw=await rawMonster("Priest")
    const key="spiritual-weapon"
    const spell=n=>n.items.find(i=>i.system.identifier===key)
    spell(raw).name="Божественное оружие"
    const original=structuredClone(raw)
    const known=d=>cast(FoundryActorAdapter.fromActor(d,{team:"enemy"}),key)
    assert.equal(known(raw)?.name,"Божественное оружие")
    assert.deepEqual(raw,original)
    for(const patch of [
        n=>n.type="character",
        n=>n.system.source.rules="2024",
        n=>n._stats.compendiumSource="Compendium.other.foo.Actor."+n.id,
        (_,i)=>i._stats.compendiumSource="Compendium.other.foo.Item."+i.id,
        (_,i)=>i.system.level=1,
        (_,i)=>i.system.activation.type="action",
        (_,i)=>i.system.uses.max="3",
        (_,i)=>i.system.range.value="45",
        (_,i)=>i.system.duration.value="2",
        (_,i)=>i.system.method="atwill",
        (_,i)=>i.system.properties.push("concentration"),
        (_,i,a)=>a.damage.parts[0].scaling.number=2,
        (_,i,a)=>a.activation.override=true,
        (_,i,a)=>a.range={override:true,units:"ft",value:"10"},
        (_,i,a)=>a.duration={override:true,units:"minute",value:"3"},
        (_,i,a)=>a.target.override=true,
        (_,i,a)=>a.uses.max="2",
        (_,i,a)=>a.consumption.scaling.allowed=true,
        (_,i,a)=>a.effects.push({_id:"customEffect"}),
        (_,i,a)=>a.damage.critical.bonus="1d6",
        (_,i,a)=>a.type="save",
        (_,i,a)=>a.attack.bonus="2",
        (_,i,a)=>a.damage.parts[0].custom.formula="5d8 + @mod",
        (_,i,a)=>a.damage.parts[0].types=["fire"],
        (_,i,a)=>a.consumption.spellSlot=false,
        (_,i,a)=>a.consumption.targets=[{type:"itemUses",value:"2"}],
        (_,i,a)=>a.damage.parts.push({...a.damage.parts[0]}),
        (_,i,a)=>i.system.activities.other={...a,_id:"other"}
    ]){
        const doc=structuredClone(raw),i=spell(doc)
        patch(doc,i,Object.values(i.system.activities)[0])
        assert.ok(!known(doc),String(patch))
    }
    const doc=structuredClone(raw)
    const i=spell(doc)
    Object.values(i.system.activities)[0].damage.parts[0].custom.formula="5d8 + @mod"
    const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    assert.match(actor.actions.find(a=>a.sourceId===i.id).damageFormula,/5d8/)
    assert.equal(actor.srd.coverage.find(c=>c.key===key).status,"partial")
})
