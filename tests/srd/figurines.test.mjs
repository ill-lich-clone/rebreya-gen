import assert from "node:assert/strict"
import {check,item,owner,devices} from "./device-fixture.mjs"
import {activate,prepared} from "./summoning-item-fixture.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {callOptions} from "../../scripts/srd/summoning.mjs"
import {fighter} from "./duel.mjs"
import {recoverObject} from "../../scripts/srd/objects.mjs"
import {resolveSrdAction,srdActionScore,srdAllowed,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {canSee,detach} from "../../scripts/srd/core.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {orderFollowers} from "../../scripts/srd/summon-control.mjs"

const prefix="figurine-of-wondrous-power-"
const cases=[
    ["ivory-goat-of-travail","41kYCmKq0PbGVKaM","giant-goat","rjqk7ToMD8sGr3n4",3],
    ["ivory-goat-of-terror","8CaODbNQtxHGuVjn","giant-goat","rjqk7ToMD8sGr3n4",3],
    ["onyx-dog","9nxSHbqlDdngtuuz","mastiff","YTpL2c3NO4sOn2UA",6],
    ["bronze-griffon","CI58LNiwrTpmWYMp","griffon","h052EIIUmRwJum65",6],
    ["marble-elephant","GP2bvHlxVi30OEmo","elephant","jLPhaBnMtAbB5dp1",24],
    ["obsidian-steed","M5qkJ7erLqWYUHa0","nightmare","5SgVGhQBswgWRwsF",24],
    ["golden-lions","Minr6xegwoHFvAjG","lion","hjhERRzafCiFFVLA",1],
    ["serpentine-owl","XEH5YErAN1WSytln","giant-owl","VVXly3ue0i3YgGrB",8],
    ["ivory-goat-of-traveling","iLt7wTWr4cJnQulJ","riding-horse","rz8UTUnFT87BsAFR",1],
    ["silver-raven","nMtmxeYrbyFdv0bg","raven","LPdX5YLlwci0NDZx",12],
    ["ebony-fly","s2kQs21J3cFg7ZSs","giant-fly","rLl22hYeAH3ljhdI",12]
]
const lions=prefix+"golden-lions",steed=prefix+"obsidian-steed",goat=prefix+"ivory-goat-of-traveling"
const griffon=prefix+"bronze-griffon", dog=prefix+"onyx-dog", terror=prefix+"ivory-goat-of-terror"

check("all eleven original figurines refer to the expected independent monster and duration in the local 2014 pack",()=>{
    for (const [key,id,creature,uuid,hours] of cases) {
        const doc=item(prefix+key)
        assert.equal(doc._id,id)
        assert.ok(doc.system.description.value.includes("Compendium.dnd5e.monsters.Actor."+uuid),key)
        const [a]=Object.values(doc.system.activities)
        assert.equal(Number(a.duration.value),hours,key)
        assert.equal(a.duration.units,"hour")
        assert.equal(profileFor(uuid)?.key,creature,key)
    }
})
check("griffons and nightmares cannot leak into spell choices including high-level fey and elemental options",()=>{
    for (const key of ["conjure-animals","conjure-fey","conjure-elemental","conjure-celestial",
        "conjure-woodland-beings","conjure-minor-elementals"]) {
        const {profiles}=callOptions(key,9)
        assert.ok(!profiles.some(p=>["griffon","nightmare"].includes(p.key)))
    }
})

const figures=actor=>devices(actor).filter(a=>a.srd?.key?.startsWith(prefix) && !a.srd.recall)
const pair=actor=>figures(actor).find(a=>a.srd.figurines===2)
const left=(c,key=c.action.sourceId)=>c.actor.pools["uses:"+key]??c.action.costs[0].remaining

check("all 11 figurines create only their fixed SRD bodies through the normal action and initiative queue",()=>{
    for (const [suffix,,key,uuid,hours] of cases) {
        const k=prefix+suffix,c=activate(k,{scene:{x:16}}),p=profileFor(uuid)
        const {action,actor,state}=c
        const old=actor.concentration={id:"old"}
        const initial=k===lions?2:k===goat?24:1
        const before=JSON.stringify(c.doc)
        assert.equal(action.range,60)
        assert.equal(action.srd.commandWord,true)
        assert.equal(left(c),initial,k)
        assert.equal(srdActionScore(c)>0,![terror,steed,prefix+"ebony-fly"].includes(k),k)
        assert.ok(c.use(),k)
        assert.equal(c.rolls(),0)
        assert.equal(c.party().length,1)
        const [t]=c.party()
        assert.equal(t.summonProfile,key)
        assert.equal(t.currentHP,p.hp)
        assert.equal(t.srdCommand.remaining,hours*600,k)
        assert.equal(t.srdCommand.ordered,k!==steed)
        assert.equal(t.srdCommand.expireOnTarget,true)
        assert.ok(Number.isFinite(t.initiative))
        assert.ok(c.sim.distance(state,actor,t)<=60)
        assert.equal(left(c),initial-1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.ok(!actor.bonusSpent && actor.concentration===old)
        assert.equal(JSON.stringify(c.doc),before)
        c.next()
        if (k!==lions) assert.ok(!c.use(action),k)
    }
})
check("figure identifiers are scoped to the real SRD document and valid Main receipt, with exact costs and activities",()=>{
    const purchased=prepared(griffon)
    purchased.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:purchased._stats.compendiumSource}}}
    delete purchased._stats
    purchased.system.identifier="localized"
    purchased.name="Грифон"
    assert.equal(figures(owner([purchased])).length,1)
    for (const patch of [d=>delete d._stats,d=>d._stats.compendiumSource="Compendium.other.items.Item."+d._id,
        d=>d.system.source.rules="2024",d=>d.system.identified=false,d=>d.system.magicAvailable=false,
        d=>d.system.quantity=0,(_,a)=>a.disabled=true,(_,a)=>a.range.value="30",(_,a)=>a.duration.value="3",
        (_,a)=>a.type="save",(_,a)=>a.consumption.targets=[],(_,a)=>a.consumption.targets[0].value="0"]) {
        const doc=prepared(griffon)
        patch(doc,Object.values(doc.system.activities)[0])
        assert.equal(figures(owner([doc])).length,0,String(patch))
    }
})
check("two lions from one action share one initiative and spend both uses, or use the same pool separately",()=>{
    const c=activate(lions)
    const both=pair(c.actor)
    assert.equal(figures(c.actor).length,2)
    assert.equal(both.costs[0].cost,2)
    assert.ok(srdActionScore({...c,action:both})>srdActionScore(c))
    assert.ok(c.use(both))
    const [a,b]=c.party()
    assert.equal(c.party().length,2)
    assert.ok(a!==b && a.initiative===b.initiative && a.summonSize===2 && b.summonSize===2)
    assert.ok(c.sim.distance(c.state,a,b)>0)
    assert.equal(left(c),0)
    c.next()
    assert.ok(!c.use() && !c.use(both))
    const d=activate(lions)
    assert.ok(d.use())
    d.next()
    assert.ok(!d.use(pair(d.actor)))
    assert.equal(left(d),1)
    assert.ok(d.use())
    assert.equal(left(d),0)
    assert.equal(d.party().length,2)
    assert.ok(d.party().every(t=>t.summonSize===1))
})
check("two separate figures keep their own pool, a single source cannot duplicate an active body",()=>{
    const first=prepared(griffon),second=prepared(griffon)
    second.id="copy"
    first.system.uses.max="2"
    const c=activate(griffon,{doc:first,others:[second]})
    assert.ok(c.use())
    c.next()
    assert.ok(!c.use())
    assert.equal(left(c),1)
    assert.ok(c.use(figures(c.actor).find(a=>a.sourceId==="copy")))
    assert.equal(left(c,"copy"),0)
})
check("command words, walls, occupancy and height gate the entire declared group before paying",()=>{
    const c=activate(lions,{scene:{x:3,width:400,height:200}})
    c.actor.srdSilenced=true
    assert.ok(!c.use())
    delete c.actor.srdSilenced
    assert.ok(!c.use(pair(c.actor)))
    assert.equal(left(c),2)
    c.state.srdObjects=[{id:"lantern",position:{x:1,y:1,elevation:0},size:{width:.5,height:.5}}]
    assert.ok(!c.use())
    c.state.srdObjects=[]
    assert.ok(c.use())
    assert.equal(left(c),1)
    const wall=activate(griffon,{scene:{x:4,width:600,height:200,walls:[{c:[100,0,100,200],move:1,sight:1}]}})
    assert.ok(!wall.use())
    assert.equal(left(wall),1)
    const roof=activate(griffon,{scene:{levels:[{_id:"low",elevation:{bottom:0,top:5}}]}})
    assert.ok(!roof.use())
    assert.equal(left(roof),1)
})
check("an onyx dog gains Intelligence 8, darkvision and sight of invisible opponents to 60 ft",()=>{
    const c=activate(dog,{scene:{x:8}})
    assert.ok(c.use())
    const [t]=c.party()
    assert.equal(t.srd.intelligence,8)
    assert.equal(t.abilityMods.int,-1)
    assert.equal(t.saveBonuses.int,-1)
    assert.equal(t.senses.darkvision,60)
    assert.equal(t.senses.seeInvisibility,60)
    c.foe.invisible=true
    assert.ok(canSee(c,t,c.foe))
    c.foe.position.x=23
    assert.ok(!canSee(c,t,c.foe))
})
check("a giant owl can receive mental orders out of earshot on its owner's plane, ordinary orders require hearing",()=>{
    for (const k of [prefix+"serpentine-owl",griffon]) {
        const c=activate(k)
        assert.ok(c.use())
        const [t]=c.party()
        t.position.x=45
        c.actor.srdSilenced=true
        t.srdCommand.ordered=false
        t.etherealPlane=true
        orderFollowers(c)
        assert.ok(!t.srdCommand.ordered)
        delete t.etherealPlane
        orderFollowers(c)
        assert.equal(t.srdCommand.ordered,k!==griffon)
        assert.ok(!c.actor.bonusSpent)
    }
})
check("noncombat figures cannot acquire a synthetic attack, including the goat of terror's rider-only activity",()=>{
    for (const k of [terror,prefix+"ebony-fly"]) {
        const c=activate(k)
        assert.ok(c.use())
        const [t]=c.party()
        assert.ok(!t.actions.some(a=>a.type==="attack"))
        assert.equal(srdActionScore(c),0)
        c.turn(t)
        assert.equal(t.damageDealt,0)
        const ai=activate(k)
        ai.turn()
        assert.equal(ai.party().length,0)
    }
})
function nightmare(alignment,roll) {
    const doc=prepared(steed)
    const user=Adapter.fromActor({id:"user",name:"user",type:"character",items:[doc],
        system:{attributes:{hp:{value:25,max:25}},details:{alignment}}},{team:"party",source:{position:{x:0,y:0}}})
    return activate(steed,{doc,user,roll})
}
check("only good users risk a 10% refusal on activation, never on previews, and nightmares only defend in melee",()=>{
    for (const [alignment,roll,disobeys] of [["CG",.099,true],["законно-добрый",.05,true],["Neutral Good",.1,false],
        ["законно-злой",0,false],["",.001,false],["neutral",0,false]]) {
        const c=nightmare(alignment,roll)
        for (let i=0;i<3;i++) assert.equal(srdTargets(c).length,1)
        assert.equal(c.rolls(),0)
        assert.ok(c.use())
        const [t]=c.party()
        assert.equal(!!t.srdCommand.disobedient,disobeys,alignment)
        assert.equal(c.rolls(),disobeys || alignment==="Neutral Good" ? 1:0)
        assert.ok(!t.srdCommand.ordered)
        t.position={x:10,y:0}
        c.turn(t)
        assert.equal(t.position.x,10)
        assert.equal(t.damageDealt,0)
        c.foe.position={x:9,y:0}
        c.foe.AC=1
        c.next()
        c.turn(t)
        assert.ok(t.damageDealt>0)
    }
})

const recalls=c=>devices(c.actor).filter(a=>a.srd?.recall)
check("recall needs an action, an actual touch on the same plane and a command word from the original user",()=>{
    const c=activate(goat,{scene:{x:10,walls:[{c:[500,0,500,400]}]}})
    assert.ok(c.use())
    const [t]=c.party(),[back]=recalls(c)
    assert.equal(back.actionSlot,"action")
    assert.equal(!!back.srd.commandWord,true)
    assert.equal(srdActionScore({...c,action:back}),0)
    assert.ok(!c.use(back))
    c.next()
    t.position={x:2,y:5}
    assert.ok(!c.use(back))
    c.actor.position={x:4,y:0}
    t.position={x:5,y:0}
    assert.ok(!c.use(back))
    c.actor.position={x:0,y:0}
    t.position={x:0,y:1}
    t.etherealPlane=true
    assert.ok(!c.use(back))
    delete t.etherealPlane
    c.actor.srdSilenced=true
    assert.ok(!c.use(back))
    delete c.actor.srdSilenced
    assert.ok(!srdTargets({...c,actor:c.foe,action:back}).length)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.ok(c.use(back))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(left(c),23)
    assert.equal(recalls(c).length,0)
    assert.equal(c.state.srdObjects.length,1)
    assert.equal(c.state.srdObjects[0].magical,true)
    assert.deepEqual(c.state.srdObjects[0].position,t.position)
    assert.ok(t.excluded && !t.srdCommand)
    c.next()
    assert.ok(!c.use() && !c.use(back))
    c.actor.position={x:5,y:6}
    recoverObject(c)
    assert.equal(c.state.srdObjects.length,1)
    c.actor.position={x:0,y:0}
    recoverObject(c)
    assert.equal(c.state.srdObjects.length,0)
    assert.ok(c.use())
    assert.equal(left(c),22)
    assert.equal(c.party().length,2)
    assert.equal(c.party().filter(x=>!x.excluded).length,1)
    assert.equal(recalls(c).length,1)
    c.next()
    assert.ok(!c.use(back))
})
check("HP loss and expiry return one physical magical figure each, never restore spent charges or duplicate a return",()=>{
    for (const end of ["zero","expiry"]) {
        const c=activate(dog)
        assert.ok(c.use())
        const [t]=c.party(),e=t.srdCommand
        t.position={x:1,y:0}
        c.next()
        if (end==="zero") c.hit(t,500)
        else {
            e.remaining=1
            srdEvent({...c,actor:t},"end")
        }
        assert.ok(t.dead && t.excluded)
        assert.equal(c.actor.srdFollowers.size,0)
        assert.equal(c.state.srdObjects.length,1)
        assert.equal(c.state.srdObjects[0].magical,true)
        assert.deepEqual(c.state.srdObjects[0].position,t.position)
        assert.equal(recalls(c).length,0)
        detach(c,e)
        assert.equal(c.state.srdObjects.length,1)
        recoverObject(c)
        assert.equal(c.state.srdObjects.length,0)
        assert.equal(left(c),0)
        assert.ok(!c.use())
        assert.equal(c.party().length,1)
        assert.ok(!c.actor.srdDestroyed?.has(dog))
    }
})
check("lions leave two distinct objects and cannot recall one another or consume the other copy's charge",()=>{
    const c=activate(lions)
    assert.ok(c.use(pair(c.actor)))
    const [a,b]=c.party(),back=a.srdCommand.follow
    assert.equal(recalls(c).length,2)
    c.next()
    a.position={x:1,y:0}
    b.position={x:7,y:0}
    assert.ok(!c.use(b.srdCommand.follow))
    assert.ok(c.use(back))
    assert.equal(recalls(c).length,1)
    assert.ok(a.excluded && !b.excluded && b.srdCommand.ordered)
    c.hit(b,300)
    assert.equal(recalls(c).length,0)
    assert.equal(c.state.srdObjects.length,2)
    assert.equal(new Set(c.state.srdObjects.map(o=>o.id)).size,2)
    assert.ok(c.state.srdObjects.every(o=>o.magical))
    c.next()
    recoverObject(c)
    assert.equal(c.state.srdObjects.length,1)
    assert.ok(!c.use())
    const d=activate(lions)
    assert.ok(d.use())
    d.hit(d.party()[0],500)
    assert.equal(d.state.srdObjects.length,1)
    d.next()
    assert.ok(d.use())
    assert.equal(left(d),0)
})
check("a disobedient nightmare refuses the word of return but reverts at zero HP",()=>{
    const c=nightmare("LG",.03)
    assert.ok(c.use())
    const [t]=c.party()
    c.next()
    t.position={x:1,y:0}
    assert.ok(!recalls(c).length || !c.use(recalls(c)[0]))
    assert.ok(!t.excluded)
    assert.equal(c.rolls(),1)
    c.hit(t,500)
    assert.equal(c.state.srdObjects.length,1)
})
check("antimagic suppresses the figure without producing a duplicate on the floor or allowing a recall",()=>{
    const c=activate(goat,{scene:{x:12}})
    assert.ok(c.use())
    const [t]=c.party(),[back]=recalls(c)
    const key="antimagic-field"
    const mage=fighter("ward","enemy",[key],{position:{...t.position}})
    c.state.combatants.push(mage)
    const action=mage.actions.find(a=>a.srd?.key===key)
    mage.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...c,actor:mage,action}))
    assert.ok(t.srdSuppressed)
    c.next()
    assert.ok(!c.use(back))
    assert.ok(!c.state.srdObjects?.length)
    assert.ok(!c.use())
    detach(c,c.state.srdZones.find(e=>e.key===key))
    assert.ok(!t.srdSuppressed && t.currentHP>0)
    assert.equal(left(c),23)
    c.actor.position={...t.position,x:t.position.x-1}
    assert.ok(c.use(back))
    assert.equal(c.state.srdObjects.length,1)
})

check("AI considers either lion count with one placement index and starts a new search after changes",()=>{
    const c=activate(lions,{scene:{x:9}})
    const world=c.state.world,scan=world.placement
    let scans=0
    world.placement=(...args)=>{++scans;return scan(...args)}
    const planning={}
    for (const action of [pair(c.actor),c.action]) assert.ok(srdTargets({...c,action,planning}).length)
    assert.equal(scans,1)
    assert.ok(c.use(c.action))
    assert.equal(c.party().length,1)
    assert.equal(scans,2)
    const d=activate(lions,{scene:{x:3,width:400,height:200}}),second={}
    assert.ok(!srdTargets({...d,action:pair(d.actor),planning:second}).length)
    assert.ok(srdTargets({...d,planning:second}).length)
    assert.ok(d.use())
    assert.equal(d.party().length,1)
})

check("a druid in wolf form cannot speak a command word or a new order but may command the owl mentally",()=>{
    for(const key of [griffon,prefix+"serpentine-owl"]) {
        const c=activate(key)
        c.foe.position.x=8
        const wild=fighter("druid","party",["wild-shape"]).actions.find(a=>a.srd?.key==="wild-shape")
        c.actor.srd.classes.druid=8
        wild.srd.formProfile="wolf"
        c.actor.actions.push(wild)
        assert.ok(c.use())
        const [t]=c.party(),back=t.srdCommand.follow
        c.next()
        assert.ok(c.use(wild))
        assert.equal(c.actor.srdForm.profile,"wolf")
        c.next()
        t.position={x:1,y:0}
        t.srdCommand.ordered=false
        orderFollowers(c)
        assert.equal(t.srdCommand.ordered,key!==griffon)
        assert.ok(!srdAllowed(c.actor,back) && !c.use(back))
        assert.ok(!c.state.srdObjects?.length)
        detach(c,c.actor.srdForm)
        orderFollowers(c)
        assert.ok(t.srdCommand.ordered)
        assert.ok(c.use(back))
        assert.equal(c.state.srdObjects.length,1)
    }
})
