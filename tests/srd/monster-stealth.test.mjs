import assert from "node:assert/strict"
import {check} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {cards} from "../../tools/combat-bestiary.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"

const map=doc=>FoundryActorAdapter.fromActor(doc,{team:"enemy"})
const feat=doc=>doc.items.find(i=>i.system.identifier==="shadow-stealth")
const attacks=(npc,id)=>npc.actions.filter(a=>a.type==="attack" && a.sourceId===id)

for(const [name,id,formula] of [["Vampire","uqHuj7Pjf2sjny21","1d6 + 4 + 3d6"],
    ["Wight","NX8cqG6aZMns8wvY","1d6 + 2"],["Shadow","2OUOBIN4TJDoL0sJ","2d6 + 2"],
    ["Cloaker","afXMbT7smRaCJbhc","2d6 + 3"],["Darkmantle","DA34sS4nWGc4OTwm","1d6 + 3"]]){
    check(name+" never repeats a base hit as a summoning or escape check",async()=>{
        const doc=await rawMonster(name),before=JSON.stringify(doc)
        const npc=map(doc)
        assert.deepEqual(attacks(npc,id).map(a=>[a.actionSlot,a.damageFormula]),[["action",formula]])
        assert.equal(JSON.stringify(doc),before)
        if(name==="Cloaker"){
            const multi=npc.actions.find(a=>a.tags.includes("multiattack"))
            assert.deepEqual(multi?.attacks.map(t=>t.damageFormula),["2d6 + 3","1d8 + 3"])
        }
        const weapon=doc.items.find(i=>i._id===id)
        const activities=Object.values(weapon.system.activities)
        const main=activities.find(a=>a.type==="attack")
        const extra=activities.find(a=>a.type==="check" || a.type==="summon")
        main.disabled=true
        assert.equal(attacks(map(doc),id).length,0)
        weapon.system.activities={[extra._id]:extra}
        assert.equal(attacks(map(doc),id).length,0)
    })
}

check("an authored alternate damage formula on an NPC weapon survives the base guard",async()=>{
    const d=await rawMonster("Cloaker")
    const weapon=d.items.find(i=>i._id==="afXMbT7smRaCJbhc")
    const a=Object.values(weapon.system.activities).find(a=>a.type==="check")
    a.activation={type:"action",value:1}
    a.damage={includeBase:false,parts:[{number:3,denomination:8,bonus:"2",types:["cold"]}]}
    const alt=map(d).actions.find(t=>t.id.includes(a._id))
    assert.ok(alt?.damageFormula?.replaceAll(" ","")==="3d8+2" && alt.damageType==="cold")
})

async function room({walls=[],lights=[],globalLight=false,x=6}={}){
    const c=verticalScene([],{globalLight,walls,lights,x})
    const s=c.target
    Object.assign(s,await monster("Shadow"),{id:s.id,position:s.position,engaged:true})
    c.state.world.setTokens(c.state.combatants)
    c.roller.d20=()=>19
    const hide=()=>c.sim.tryHide(c.state,s,c.roller)
    return {...c,s,hide}
}
const gate={id:"gate",c:[300,0,300,1200],move:20,sight:20,light:20,sound:20,door:1,ds:0}
const lamp=(x,bright,dim)=>({id:"glow",x:x*100+50,y:250,config:{bright,dim,angle:360}})

check("the genuine Shadow can hide as a bonus action in darkness but gains no Dash or Disengage",async()=>{
    const c=await room()
    const {s,sim,state}=c
    assert.equal(s.srd.monster.shadowStealth,true)
    assert.ok(!sim.bonusMovement(s) && !sim.bonusMovement(s,true))
    assert.ok(c.hide() && s.sneaking && s.bonusSpent && s.actionSlotsRemaining===1)
    assert.ok(!c.hide())
    s.bonusSpent=false
    assert.ok(!sim.tryHide({...state,world:null},s,c.roller))
    const b=await room()
    assert.ok(b.sim.playTurn(b.state,b.s,b.roller,b.roundStats))
    assert.ok(b.s.bonusSpent && b.s.sneaking)
})

check("illumination at the Shadow and an observer's actual sight gate its bonus Hide",async()=>{
    const dim=await room({walls:[gate],lights:[lamp(6,0,10)]})
    assert.equal(dim.state.world.illumination(dim.s),"dim")
    assert.ok(dim.hide())
    const bright=await room({walls:[gate],lights:[lamp(6,10,10)]})
    assert.equal(bright.state.world.illumination(bright.s),"bright")
    assert.ok(!bright.hide() && !bright.s.bonusSpent)
    const watched=await room({lights:[lamp(6,0,10)]})
    assert.ok(watched.state.world.canSee(watched.actor,watched.s))
    assert.ok(!watched.hide() && !watched.s.bonusSpent)
    const vision=await room()
    vision.actor.senses.darkvision=60
    assert.ok(!vision.hide() && !vision.s.bonusSpent)
})

check("opening a door exposes the hidden Shadow without changing an independent scene",async()=>{
    const opts={walls:[gate],lights:[lamp(1,45,50)]}
    const c=await room(opts),b=await room(opts)
    const {s,state,sim,actor}=c
    assert.ok(c.hide())
    assert.ok(changeDoor(sim,state,actor,"gate",true,30))
    assert.ok(state.world.canSee(actor,s) && !s.sneaking)
    assert.equal(state.world.illumination(s),"bright")
    s.bonusSpent=false
    assert.ok(!c.hide())
    assert.ok(b.hide() && b.state.world.illumination(b.s)==="dark")
})

check("the Shadow audit binds the feature to the original source and correct check, independent of text",async()=>{
    const d=await rawMonster("Shadow")
    const i=feat(d)
    i.name="Иное название"
    i.system.description.value=""
    const via=doc=>cards(doc,map(doc)).find(c=>c.id===i._id)?.via
    assert.equal(via(d),"shadowStealth")
    for(const change of [
        doc=>doc.system.source.rules="2024",
        doc=>doc._stats.compendiumSource="Compendium.other.monsters.Actor."+doc.id,
        (_,f)=>f.system.source.rules="2024",
        (_,f)=>f._stats.compendiumSource="Compendium.other.monsterfeatures.Item.nUVFUgyKK7fmQaFh",
        (_,f)=>f.system.identifier="other",
        (_,f)=>f.system.uses.max="1",
        (d,f,a)=>a.disabled=true,
        (d,f,a)=>a._id="notOriginal",
        (d,f,a)=>a.check.associated=["prc"],
        (d,f,a)=>a.activation.type="action",
        (d,f,a)=>a.consumption.targets.push({type:"itemUses",value:"1"})
    ]){
        const doc=structuredClone(d),row=feat(doc)
        change(doc,row,Object.values(row.system.activities)[0])
        assert.ok(!map(doc).srd?.monster?.shadowStealth && !via(doc),String(change))
    }
})
