import assert from "node:assert/strict"
import { fighter } from "./duel.mjs"
import { dropObject,recoverObject } from "../../scripts/srd/objects.mjs"
import { spellHit } from "../../scripts/srd/special.mjs"
import { transform } from "../../scripts/srd/forms.mjs"
import { detach,effect } from "../../scripts/srd/core.mjs"
import { check, item } from "./device-fixture.mjs"
import { item as feature } from "./duel.mjs"
import { trial, imported } from "../../tools/combat-origin-context.mjs"
import { shotPart } from "../../scripts/srd/weapon-skills.mjs"

const bracers=()=>item("bracers-of-archery")
const activity=i=>Object.values(i.system.activities)[0]
function document(equipment,{klass="wizard",prof=[],casting="int",bonuses}={}) {
    return {type:"character",id:"tester",name:"Tester",items:[...equipment,{type:"class",system:{identifier:klass,levels:5}}],
        system:{details:{level:5},traits:{weaponProf:{value:prof}},bonuses,
            attributes:{hp:{max:90,value:90},prof:3,spellcasting:casting,spelldc:13},
            abilities:Object.fromEntries(["str","dex","int","wis","con","cha"].map(key=>[key,{value:14,mod:2}]))}}
}
function bow({kind="longbow",extra=[],change=()=>{},prof=[],arrows=["arrow"],bonuses}={}) {
    const weapon=item(kind)
    const pair=bracers()
    const doc=document([weapon,pair,...extra,...arrows.map(k=>item(k))],{prof,bonuses})
    change(pair,weapon,doc)
    const before=JSON.stringify(doc)
    const actor=imported(doc)
    assert.equal(JSON.stringify(doc),before)
    const a=actor.actions.find(x=>x.sourceId===weapon.id)
    const c=trial(actor)
    c.target.position.x=6
    c.roller.die=()=>2
    const roll=(crit=false,part=a.attacks[0])=>c.sim.rollDamageParts(c.roller,part,a,{critical:crit})
    return {...c,a,roll}
}

check("archery bracers fill only missing proficiency and give two physical damage per shot without enchanting arrows",()=>{
    for (const [kind,bonus] of [["longbow",0],["shortbow",0],["longbow-1",1],["shortbow-2",2]]) {
        for (const [prof,set] of [[[],null],[["sim","mar"],null],[[],1],[[],0]]) {
            const {a,roll}=bow({kind,prof,change:(p,w)=>{p.name="Другое имя";p.system.identifier="local";w.system.proficient=set}})
            assert.equal(a.attackBonus,5+bonus,kind+" "+set)
            assert.equal(roll()[0].amount,6+bonus)
            assert.equal(roll(true)[0].amount,8+bonus)
            assert.equal(!!roll()[0].magical,bonus>0)
        }
    }
    const {a,roll}=bow({extra:[feature("archery"),feature("extra-attack"),{...bracers(),id:"second"}]})
    assert.equal(a.attacks.length,2)
    for (const part of a.attacks) {
        assert.equal(part.attackBonus,7)
        assert.equal(roll(false,part)[0].amount,6)
    }
})

check("prepared modifiers, fixed accuracy, active transfers and mixed damage keep the authored parts",()=>{
    const fixed=bow({change:(_,w)=>Object.assign(activity(w).attack,{flat:true,bonus:"11"})})
    assert.equal(fixed.a.attackBonus,11)
    assert.equal(fixed.roll()[0].amount,6)
    const prepared=bow({change:(_,w)=>{
        w.system.prof={term:"3"}
        activity(w).getAttackData=()=>({parts:["2","3","4"]})
        activity(w).labels={damages:[{formula:"7",type:"fire"},{formula:"8",type:"piercing"}]}
    }})
    assert.equal(prepared.a.attackBonus,9)
    assert.deepEqual(prepared.roll().map(p=>p.amount),[7,10])
    const shot=shotPart(prepared.a.attacks[0],{magic:true,bonus:1})
    assert.deepEqual(prepared.roll(false,shot).map(p=>p.amount),[7,11])
    const transferred=bow({change:(p,w)=>{
        p.effects=[{transfer:true,changes:[{key:"system.bonuses.rwak.damage",mode:2,value:"2"}]}]
        activity(w).labels={damages:[{formula:"1d8 + 2 + 2",type:"piercing"}]}
    }})
    assert.equal(transferred.roll()[0].amount,6)
    const unrelated=bow({bonuses:{rwak:{damage:"2"}}})
    assert.equal(unrelated.roll()[0].amount,8)
})

check("magic and ordinary ammunition are consumed by their own attack once in an extra attack",()=>{
    const c=bow({arrows:["arrow-1","arrow"],extra:[feature("extra-attack")]})
    const {a,state,sim,roller,actor,target,roundStats}=c
    target.AC=5
    roller.d20Result=()=>({value:15,rolls:[15]})
    const ammo=a.srd.ammunition
    assert.equal(ammo.length,2)
    assert.ok(sim.resolveTurnAction(state,actor,a,roller,roundStats))
    assert.equal(target.currentHP,137)
    assert.deepEqual(ammo.map(row=>actor.pools[row.key]),[0,0])
    assert.equal(c.roll()[0].amount,6)
})

check("a verified Main pair works, a fake source and other weapons do not gain proficiency or damage",()=>{
    const main=bow({change:p=>{
        p.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"x",rowId:"y",sourceUuid:p._stats.compendiumSource}}}
        delete p._stats
    }})
    assert.equal(main.roll()[0].amount,6)
    assert.equal(main.a.attackBonus,5)
    const crossbow=bow({kind:"light-crossbow",arrows:[]})
    assert.equal(crossbow.a.attackBonus,2)
    assert.equal(crossbow.roll()[0].amount,4)
    for(const change of [p=>p.type="loot",p=>p.system.quantity=0,p=>p.system.attuned=false,p=>p.system.equipped=false,
        p=>p.system.identified=false,p=>p.system.magicAvailable=false,p=>p.system.source.rules="2024",
        p=>delete p._stats,(_,w)=>w.system.type.baseItem="fakebow"]) {
        const {a,roll}=bow({change})
        assert.equal(a.attackBonus,2,String(change))
        assert.equal(roll()[0].amount,4,String(change))
    }
})

function mage({bonus=2,cover=2,d20=5,spell="fire-bolt",extra=[],change=()=>{}}={}) {
    const wand=item("wand-of-the-war-mage-"+bonus)
    const bolt=item(spell,"spells")
    const doc=document([wand,bolt,...extra])
    change(wand,bolt,doc)
    const before=JSON.stringify(doc)
    const actor=imported(doc)
    assert.equal(JSON.stringify(doc),before)
    const c=trial(actor)
    const a=actor.actions.find(a=>a.srd?.key===spell)
    c.target.position.x=6
    c.start()
    c.state.world={...c.state.world,cover:()=>cover}
    c.roller.d20Result=()=>({value:d20,rolls:[d20]})
    c.roller.d20=()=>d20
    const chance=(action=a,ranged=true)=>c.sim.estimatedAttackChance(c.state,actor,c.target,action,ranged)
    const loss=()=>{
        const before=c.target.currentHP
        assert.ok(c.cast(a))
        return before-c.target.currentHP
    }
    return {...c,a,chance,loss}
}

check("each war wand changes spell attack accuracy and half cover for AI and damage, but never adds damage or save DC",()=>{
    for(const bonus of [1,2,3]) {
        const c=mage({bonus,d20:7-bonus})
        assert.equal(c.chance(),(14+bonus)/20)
        assert.equal(c.a.saveDC,13)
        assert.equal(c.loss(),6)
        assert.equal(c.actor.resourcesUsed,0)
        const lower=mage({bonus,d20:6-bonus})
        assert.equal(lower.loss(),0)
        const full=mage({bonus,d20:7-bonus,cover:0})
        assert.equal(full.loss(),6)
        const three=mage({bonus,d20:7-bonus,cover:5})
        assert.equal(three.chance(),(9+bonus)/20)
        assert.equal(three.loss(),0)
        const solid=mage({bonus,d20:19,cover:Infinity})
        assert.equal(solid.loss(),0)
        assert.equal(solid.chance(),0)
    }
})

check("a shield reaction sees the real total and half cover on both attack paths, a weapon does not benefit",()=>{
    for (const special of [true,false]) {
        const c=mage()
        const victim=fighter("target","enemy",["shield"],{AC:12,position:c.target.position})
        Object.assign(c.target,victim)
        assert.equal(c.chance({tags:["weapon","weaponAttack","ranged"],attackBonus:5}),.6)
        const before=c.target.spellSlots[1]?.value
        if (special) assert.equal(spellHit({...c,action:c.a},c.target),false)
        else assert.equal(c.loss(),0)
        assert.equal(c.target.reactionAvailable,false)
        assert.equal(c.target.spellSlots[1].value,before-1)
    }
    const c=mage({spell:"ray-of-enfeeblement"})
    assert.equal(spellHit({...c,action:c.a},c.target),true)
})

check("one strongest wand applies, dropping it reveals the weaker one and a merged shape has neither",()=>{
    const c=mage({extra:[item("wand-of-the-war-mage-1")]})
    assert.equal(c.chance(),.8)
    const drop=c.actor.srd.heldObjects.find(o=>o.sourceId.endsWith("-2"))
    dropObject(c,c.actor,drop)
    assert.equal(c.chance(),.75)
    assert.equal(spellHit({...c,action:c.a},c.target),false)
    recoverObject(c)
    assert.equal(c.chance(),.8)
    assert.equal(spellHit({...c,action:c.a},c.target),true)
    const form={...c,key:"polymorph",actor:c.target,action:{id:"shape",name:"Shape",spellLevel:4,
        tags:["spell"],srd:{key:"polymorph"}},rule:{rounds:10}}
    assert.ok(transform(form,c.actor))
    assert.equal(c.chance(),.6)
    detach(c,effect(c.actor,"polymorph"))
    assert.equal(c.chance(),.8)
})

check("war wands match Main, respect transferred totals separately and ignore no-caster and unavailable items",()=>{
    const main=mage({change:w=>{
        w.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"x",rowId:"y",sourceUuid:w._stats.compendiumSource}}}
        delete w._stats
        w.system.identifier="translated"
    }})
    assert.equal(main.loss(),6)
    const transferred=mage({change:(w,b,d)=>{
        w.effects=[{transfer:true,changes:[{key:"system.bonuses.rsak.attack",mode:2,value:"2"}]}]
        d.system.bonuses={rsak:{attack:"2"}}
        activity(b).labels={modifier:"+7"}
    }})
    assert.equal(transferred.a.attackBonus,7)
    assert.equal(transferred.chance(),.8)
    dropObject(transferred,transferred.actor,transferred.actor.srd.heldObjects[0])
    assert.equal(transferred.chance(),.6)
    const unrelated=mage({change:(_,b)=>activity(b).labels={modifier:"+7"}})
    assert.equal(unrelated.chance(),.9)
    for(const change of [w=>w.system.quantity=0,w=>w.type="loot",w=>w.system.attuned=false,w=>w.system.equipped=false,
        w=>w.system.identified=false,w=>w.system.magicAvailable=false,w=>w.system.source.rules="2024",
        w=>delete w._stats,w=>w.system.type.value="rod"]) {
        const c=mage({change})
        assert.equal(c.chance(),.6,String(change))
        assert.equal(c.loss(),0)
    }
    const fighter=imported(document([item("wand-of-the-war-mage-3")],{klass:"fighter",casting:""}))
    const {state,sim,target}=trial(fighter)
    target.position.x=6
    assert.equal(sim.estimatedAttackChance(state,fighter,target,{tags:["rsak","spell"],attackBonus:5},true),.7)
})

check("suppression of the native effect or a temporary field disables aim without removing the item",()=>{
    for (const flag of ["disabled","isSuppressed"]) {
        const off=g=>g.effects[0][flag]=true
        const a=bow({change:off})
        assert.equal(a.a.attackBonus,2,flag)
        assert.equal(a.roll()[0].amount,4,flag)
        const c=mage({change:off})
        assert.equal(c.chance(),.6,flag)
    }
    const field=c=>c.state.srdAntimagic=new Set([{actor:c.actor,zone:{radius:10}}])
    const c=mage()
    field(c)
    assert.equal(c.chance(),.6)
    c.state.srdAntimagic.clear()
    assert.equal(c.chance(),.8)
    const b=bow({change:(_,w,d)=>d.items.find(i=>i.id==="arrow").system.quantity=3})
    b.target.AC=12
    let roll=7
    b.roller.d20Result=()=>({value:roll,rolls:[roll]})
    const fire=()=>b.sim.resolveAttackDamage(b.state,b.actor,b.target,b.a,b.roller,b.roundStats,b.a.attacks[0])
    field(b)
    assert.ok(!fire())
    roll=15
    assert.ok(fire())
    assert.equal(b.target.currentHP,146)
    b.state.srdAntimagic.clear()
    roll=7
    assert.ok(fire())
    assert.equal(b.target.currentHP,140)
})

check("fixed legacy bow accuracy is not reinterpreted as an untrained shot",()=>{
    const c=bow({change:(_,w)=>{
        w.system.activities={}
        w.system.attackBonus="11"
        w.system.actionType="rwak"
        w.system.damage.parts=[["1d8 + 2","piercing"]]
    }})
    assert.equal(c.a.attackBonus,11)
    assert.equal(c.roll()[0].amount,6)
})

check("wand accuracy applies to each ray and to melee spell attacks",()=>{
    for (const [spell,hits,ranged] of [["scorching-ray",3,true],["shocking-grasp",1,false]]) {
        const c=mage({spell})
        if (!ranged) c.target.position.x=3
        else c.actor.spellSlots={2:{value:2,max:2}}
        let attacks=0
        c.roller.d20Result=()=>{attacks++;return {value:5,rolls:[5]}}
        assert.equal(c.chance(c.a,ranged),.8)
        assert.ok(c.loss()>0)
        assert.equal(attacks,hits)
    }
})

check("a field suppresses only a prepared bracer's own proficiency and never native training",()=>{
    for (const trained of [false,true]) {
        const c=bow({prof:["longbow"],change:(pair,w,d)=>{
            w.system.prof={term:"3"}
            activity(w).getAttackData=()=>({parts:["2","3"]})
            d._source={system:{traits:{weaponProf:{value:trained?["mar"]:[]}}}}
        }})
        c.state.srdAntimagic=new Set([{actor:c.actor,zone:{radius:10}}])
        c.roller.d20Result=()=>({value:7,rolls:[7]})
        const {a,sim,state,actor,target,roller,roundStats}=c
        assert.equal(a.attackBonus,5)
        assert.equal(sim.resolveAttackDamage(state,actor,target,a,roller,roundStats,a.attacks[0]),trained)
        assert.equal(target.currentHP,trained?146:150)
    }
})

check("the bonus of a prepared wand vanishes when equipment merges but the druid keeps spells",()=>{
    const c=mage({extra:[feature("beast-spells"),feature("wild-shape")],change:(w,b,d)=>{
        d.items.find(i=>i.type==="class").system={identifier:"druid",levels:18}
        d.system.details.level=18
        d.system.bonuses={rsak:{attack:"2"}}
        activity(b).labels={modifier:"+7"}
    }})
    assert.equal(c.a.attackBonus,7)
    assert.equal(c.chance(),.8)
    const form={...c,key:"wild-shape",action:c.actor.actions.find(a=>a.srd?.key==="wild-shape"),rule:{rounds:10}}
    assert.ok(transform(form,c.actor))
    assert.ok(c.actor.actions.some(a=>a.srd?.key==="fire-bolt"))
    assert.equal(c.chance(),.6)
    detach(c,effect(c.actor,"wild-shape"))
    assert.equal(c.chance(),.8)
})

check("bracers cannot add physical damage to a purely elemental shot",()=>{
    const c=bow({change:(pair,w)=>activity(w).labels={damages:[{formula:"8",type:"fire"}]}})
    assert.equal(c.a.attackBonus,5)
    assert.equal(c.roll()[0].amount,8)
})

check("antimagic removes a transferred archery bonus only where the actor actually contributed it",()=>{
    for(const kind of ["longbow-3","longbow"]) for(const includeBase of [true,false]) {
        const c=bow({kind,arrows:["arrow"],bonuses:{rwak:{damage:"2"}},
            change:(p,w)=>{
                p.effects=[{transfer:true,changes:[{key:"system.bonuses.rwak.damage",mode:2,value:"2"}]}]
                w.system.damage.base.types=["fire"]
                Object.assign(activity(w).damage,{includeBase,parts:[{formula:"6",types:["piercing"]}]})
            }})
        const {a,sim,state,actor,target,roller,roundStats,roll}=c
        const parts=()=>roll(false,a.attacks[0]).map(p=>p.amount)
        const original=includeBase ? [kind==="longbow-3"?9:6,6] : [6]
        assert.deepEqual(parts(),original)
        target.AC=4
        roller.d20Result=()=>({value:17,rolls:[17],mode:"normal"})
        state.srdAntimagic=new Set([{actor,zone:{radius:5}}])
        target.immunities=includeBase?["piercing"]:[]
        const hp=target.currentHP
        sim.resolveAttackDamage(state,actor,target,a,roller,roundStats,a.attacks[0])
        assert.equal(hp-target.currentHP,includeBase?4:6,kind+" includeBase="+includeBase)
        assert.deepEqual(parts(),original)
    }
})

check("dnd5e 6 prepared wand accuracy applies once and disappears after dropping the item",()=>{
    const c=mage({change:(w,b,d)=>{
        w.effects=[{transfer:true,active:true,system:{changes:[{key:"system.rolls.attack.rsak.bonus",type:"add",value:"2"}]}}]
        d.system.rolls={attack:{rsak:{bonus:"2"}}}
        activity(b).labels={modifier:"+7"}
    }})
    assert.equal(c.a.attackBonus,7)
    assert.equal(c.chance(),.8)
    dropObject(c,c.actor,c.actor.srd.heldObjects[0])
    assert.equal(c.chance(),.6)
})

check("dnd5e 6 prepared bracer damage is not applied twice",()=>{
    const b=bow({change:(pair,weapon,doc)=>{
        pair.effects=[{transfer:true,active:true,system:{changes:[{key:"system.rolls.damage.rwak.bonus",type:"add",value:"2"}]}}]
        doc.system.rolls={damage:{rwak:{bonus:"2"}}}
        activity(weapon).labels={damages:[{formula:"6",type:"piercing"}]}
    }})
    assert.equal(b.roll()[0].amount,6)
    assert.equal(b.a.srd.archeryBracers.bonus,0)
})
