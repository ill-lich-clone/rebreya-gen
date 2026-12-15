import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"

check("the wolf's save is only made on a hit and cannot repeat the bite",async()=>{
    const c=await encounter("Wolf","Bite")
    assert.equal(c.actor.actions.length,1)
    assert.equal(c.attack(1),0)
    assert.equal(c.modes.length,1)
    assert.equal(c.attack(13,11),4)
    assert.equal(c.target.conditions.length,0)
    assert.equal(c.attack(13,10),4)
    assert.equal(c.modes.length,5)
    assert.ok(c.target.conditions.some(e=>e.id==="prone"))
})
check("only the secondary poison is halved and it never doubles on a critical",async()=>{
    const c=await encounter("Giant Spider","Bite")
    assert.equal(c.attack(13,10),5+4)
    assert.equal(c.attack(13,11),5+2)
    assert.equal(c.attack(20,10),7+4)
    assert.equal(c.target.conditions.length,0)
    assert.equal(c.actor.actions.filter(a=>a.sourceId===c.action.sourceId).length,1)
    const tiny=await encounter("Spider","Bite")
    assert.equal(tiny.actor.actions.filter(a=>a.sourceId===tiny.action.sourceId).length,1)
    assert.equal(tiny.attack(17,19),1)
    assert.equal(tiny.attack(17,1),2)
})
check("ghoul paralysis honors eligibility, immunity and end of turn saves",async()=>{
    for(const [kind,species,allowed] of [["undead","zombie",false],["humanoid","elf",false],["humanoid","human",true]]){
        const c=await encounter("Ghoul","Claws")
        Object.assign(c.target.srd,{kind,species})
        c.attack(18,9)
        assert.equal(c.modes.length,allowed?2:1)
        assert.equal(c.target.conditions.length,allowed?1:0)
        if(!allowed) continue
        const e=c.target.conditions[0]
        assert.equal(e.id,"paralyzed")
        assert.deepEqual(e.endSave,{ability:"con",dc:10})
        c.roller.d20=()=>10
        assert.ok(c.sim.endConditionSave(c.state,c.target,e,c.roller))
    }
    const c=await encounter("Ghoul","Claws")
    c.target.conditionImmunities.push("paralyzed")
    c.attack(18,1)
    assert.equal(c.target.conditions.length,0)
})
check("linked monster multiattack respects sentences, action budget and individual save riders",async()=>{
    for (const [name,list] of [
        ["Veteran",["Longsword","Longsword","Shortsword"]],
        ["Bandit Captain",["Scimitar","Scimitar","Dagger"]],
        ["Brown Bear",["Bite","Claws"]],
        ["Hill Giant",["Greatclub","Greatclub"]]
    ]) {
        const c=await encounter(name,"Multiattack")
        assert.deepEqual(c.action.components.map(a=>a.name),list,name)
        assert.equal(c.actor.actions.some(a=>a.tags.includes("offhand")),false,name)
        c.attack(15,15,15,15)
        assert.equal(c.modes.length,list.length,name)
    }
    const c=await encounter("Giant Scorpion","Multiattack")
    assert.equal(c.attack(15,15,15,3),4+4+5+12)
    assert.equal(c.modes.length,4)
})

check("ghouls prefer claws only when paralysis can still benefit them, without rolling to plan",async()=>{
    const c=await encounter("Ghoul","Claws")
    c.state.options.useTacticalVariance=false
    const decide=()=>c.sim.chooseAction(c.state,c.actor)?.name
    assert.equal(decide(),"Claws")
    c.target.srd.kind="undead"
    assert.equal(decide(),"Bite")
    c.target.srd.kind="humanoid"
    c.target.conditionImmunities.push("paralyzed")
    assert.equal(decide(),"Bite")
    c.target.conditionImmunities=[]
    c.target.conditions=[{id:"paralyzed"}]
    assert.equal(decide(),"Bite")
    c.target.conditions=[]
    c.target.saveBonuses.con=20
    assert.equal(decide(),"Bite")
    assert.equal(c.target.currentHP,c.target.maxHP)
    assert.equal(c.modes.length,0)
})

check("a living but unconscious character continues making repeat saves and advancing durations",async()=>{
    const c=await encounter("Ghoul","Claws")
    c.attack(15,1)
    c.target.lifeState="stable"
    c.target.currentHP=0
    c.target.conditions.push({id:"unconscious",durationRounds:0})
    c.roller.d20=()=>1
    c.sim.takeTurn(c.state,c.target,c.roller,c.roundStats)
    assert.equal(c.target.conditions.find(e=>e.id==="paralyzed").remainingRounds,9)
    c.roller.d20=()=>14
    c.sim.takeTurn(c.state,c.target,c.roller,c.roundStats)
    assert.deepEqual(c.target.conditions.map(x=>x.id),["unconscious"])
    assert.equal(c.target.currentHP,0)
})

check("exact embedded references win over translated aliases in legendary actions and multiattack",async()=>{
    const {rawMonster}=await import("./monster-fixture.mjs")
    const {FoundryActorAdapter:Adapter}=await import("../../scripts/foundry-actor-adapter.mjs")
    for(const syntax of ["id","uuid","uuid-link","uuid-link-raw"]) {
        const d=await rawMonster("Ancient Bronze Dragon")
        const get=k=>d.items.find(i=>i.system.identifier===k)
        const tail=get("tail"),legend=get("tail-attack"),multi=get("multiattack")
        const bite=get("bite"),claw=get("claw"),breath=get("breath-weapons")
        const adapt=()=>Adapter.fromActor(d,{team:"enemy"}).actions
        const from=(actors,i)=>actors.find(a=>a.sourceId===i.id)
        const original=from(adapt(),tail)
        for (const i of [tail,bite,claw,breath]) i.name="Одна и та же подпись"
        tail.uuid="Actor."+d.id+".Item."+tail.id
        const link=syntax==="uuid"?"@UUID["+tail.uuid+"]":syntax.startsWith("uuid-link")?"[[/item "+tail.uuid+"]]":"[[/item ."+tail.id+"]]"
        if(syntax==="uuid-link-raw") delete tail.uuid
        legend.system.description.value=link+"{Одна и та же подпись}"
        const actions=adapt(),strike=from(actions,legend)
        assert.equal(strike?.type,"attack",syntax)
        assert.equal(strike.damageFormula,original.damageFormula)
        assert.equal(strike.actionSlot,"legendary")
        assert.deepEqual(from(actions,multi).components.map(x=>x.sourceId),[bite.id,claw.id,claw.id])
        for(const a of Object.values(tail.system.activities))a.disabled=true
        multi.system.description.value="Makes two attacks with its "+link+"{Одна и та же подпись}."
        const off=adapt()
        assert.ok(!from(off,legend),syntax)
        assert.ok(!from(off,multi),syntax)
        bite.name="Особый укус"
        legend.system.description.value="[[/item .missing]]{Особый укус}"
        assert.equal(from(adapt(),legend)?.type,"attack")
    }
})
