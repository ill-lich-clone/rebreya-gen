import assert from "node:assert/strict"
import {check,held} from "./cast-weapon-fixture.mjs"
import {item} from "./magic-weapon-fixture.mjs"
import {fighter,item as feature} from "./duel.mjs"
import {opponent} from "../../tools/combat-origin-context.mjs"
import {attach,effect} from "../../scripts/srd/core.mjs"
import {suppress} from "./mobility-fixture.mjs"

const axes=["berserker-battleaxe","berserker-handaxe","berserker-greataxe"]
const swords=["vorpal-longsword","vorpal-greatsword","vorpal-scimitar"]
async function battle(key=axes[0],opts={}) {
    const c=await held(key,{owner:"fighter",viaMain:true,...opts})
    const {actor,target,roller}=c
    const roll=value=>{roller.d20Result=mode=>{c.mode=mode;return {value,rolls:[value],mode:"normal"}}}
    roll(14)
    roller.d20=()=>5
    roller.die=()=>3
    const add=(id,x,y,team="party")=>{
        const other=opponent(id,x,y)
        other.team=team
        other.engaged=true
        c.state.combatants.push(other)
        return other
    }
    const turn=()=>c.sim.runTurn(c.state,actor,roller,c.roundStats)
    const strike=(a=c.attack,t=target)=>c.sim.resolveAttackDamage(c.state,actor,t,a,roller,c.roundStats,a.attacks[0])
    return Object.assign(c,{roll,add,turn,strike})
}

check("all six installed weapons and Main copies have no independent damage or save action",async()=>{
    for (const viaMain of [false,true]) for (const key of [...axes,...swords]) {
        const c=await battle(key,{viaMain})
        assert.ok(c.attack && c.actions.every(a=>a.type==="attack"),key)
        assert.equal(c.attack.attackBonus,axes.includes(key)?6:8)
        assert.equal(c.attack.costs.length,0)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("a vorpal edge bypasses only slashing resistance, including on a non-critical opportunity attack",async()=>{
    for (const key of swords) for(const defense of ["resistances","immunities","vulnerabilities"]) {
        const {actor,sim,state,attack,target,roller,roundStats}=await battle(key)
        target[defense]=["slashing"]
        const part={...attack.attacks[0],opportunity:true}
        const amount=key==="vorpal-greatsword"?11:8
        assert.ok(sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats,part))
        assert.equal(150-target.currentHP,defense==="immunities"?0:defense==="vulnerabilities"?2*amount:amount)
        assert.equal(actor.resourcesUsed,0)
    }
})

check("only natural 20 triggers the vorpal outcome, extra 6d8 is rolled once and immunity stays absolute",async()=>{
    for (const [type,roll,loss,dead] of [["humanoid",20,150,true],["legendary",20,29,false],
        ["humanoid",19,11,false],["humanoid",14,8,false],["ooze",20,29,false],["immune",20,0,false],
        ["unknown",20,11,false],["death-ward",20,11,false]]) {
        const c=await battle(swords[0])
        const t=c.target
        t.srd={kind:type==="ooze"?"ooze":type==="unknown"?"":"humanoid"}
        t.resistances=["slashing"]
        if(type==="legendary") t.legendaryActionsMax=1
        if(type==="immune") t.immunities=["slashing"]
        if(type==="death-ward") attach({...c,actor:t,action:{srd:{key:type}}},t)
        c.actor.srd.criticalThreshold=19
        c.roll(roll)
        assert.ok(c.strike())
        assert.equal(t.dead,dead,type+roll)
        assert.equal(150-t.currentHP,loss,type+roll)
        if(type==="death-ward") assert.ok(!effect(t,type))
        if(type==="unknown") assert.ok(c.actor.srd.coverage.some(r=>r.name===c.doc.name && r.status==="partial"))
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("an unattuned, suppressed or disabled vorpal source cannot bypass resistance or apply its natural 20 rider",async()=>{
    for (const mode of ["unattuned","field","disabled"]) {
        const c=await battle(swords[0],{patch:{attuned:mode!=="unattuned"},change:i=>{
            if (mode==="disabled") Object.values(i.system.activities).find(a=>a.type==="damage").disabled=true
        }})
        c.target.srd={kind:"humanoid"}
        c.target.resistances=["slashing"]
        if(mode==="field") suppress(c)
        c.roll(20)
        assert.ok(c.strike())
        assert.ok(!c.target.dead,mode)
        assert.equal(c.target.currentHP,mode==="disabled"?139:146,mode)
    }
})

check("Berserker axes increase maximum HP once by class level without healing or duplicating a prepared value",async()=>{
    for(const key of axes) for(const [mode,max] of [["raw",95],["unattuned",90],["prepared",95]]) {
        const c=await battle(key,{patch:{attuned:mode!=="unattuned"},change:(_,h)=>{
            if(mode==="prepared") {
                h._source={system:{attributes:{hp:{max:90}}}}
                h.system.attributes.hp.max=95
            }
        }})
        assert.equal(c.actor.baseMaxHP,max,key+"-"+mode)
        assert.equal(c.actor.currentHP,90)
        assert.equal(c.actor.maxHP,max)
        const clone=c.actor.cloneForRun()
        assert.equal(clone.maxHP,max)
        assert.equal(JSON.stringify(c.hero),c.source)
    }
})

check("only damage dealt by a hostile creature can trigger the DC 15 Wisdom save, not a miss or self damage",async()=>{
    for (const mode of ["hostile","self","ally","hazard","zero","dropped","unattuned","field","saved"]) {
        const c=await battle(axes[0],{patch:{attuned:mode!=="unattuned"}})
        const {target,actor,sim,state,roller,roundStats}=c
        if (mode==="dropped") actor.srdDropped=new Set([c.doc.id])
        if (mode==="field") suppress(c)
        if (mode==="ally") target.team="party"
        let saves=0
        actor.saveBonuses.wis=2
        roller.d20=()=>{saves++;return mode==="saved"?13:12}
        const source=mode==="self"?actor:target
        sim.applyDamage(state,source,actor,{type:"damage",name:"trigger",damageType:"cold",tags:[],environmental:mode==="hazard"},
            mode==="zero"?0:1,roundStats,{roller})
        assert.equal(saves,["hostile","saved"].includes(mode)?1:0,mode)
        assert.equal(!!actor.srdBerserk,mode==="hostile",mode)
    }
})

check("a cursed owner attacks a nearer ally before moving to the next nearest on extra attack",async()=>{
    const c=await battle(axes[2],{extras:[feature("extra-attack")]})
    c.target.position.x=5
    const friend=c.add("friend",3,2)
    friend.currentHP=1
    c.start()
    c.hit(2)
    assert.ok(c.actor.srdBerserk)
    assert.equal(c.attack.attacks.length,2)
    assert.ok(c.turn())
    assert.equal(friend.currentHP,0)
    assert.equal(c.target.currentHP,144) // 1d12 showing 3, Strength +2, enchantment +1
    assert.ok(c.sim.distance(c.state,c.actor,c.target)<=5)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.actionUses[c.attack.name],1)
    assert.equal(JSON.stringify(c.hero),c.source)
})

check("equal distance choices consume a single seeded draw and a living target takes the full attack",async()=>{
    for(const draw of [1,2,1]) {
        const c=await battle(axes[0],{extras:[feature("extra-attack")]})
        const ally=c.add("ally",2,3)
        const rolls=[]
        c.roller.die=n=>{if (n===2) rolls.push(n);return n===2?draw:3}
        c.hit(1)
        c.turn()
        assert.deepEqual(rolls,[2])
        assert.equal(c.target.currentHP,draw===1?138:150)
        assert.equal(ally.currentHP,draw===2?138:150)
    }
})

check("a perceived friend sustains berserk at the start of a turn, silence plus no sight or a 65 foot gap ends it",async()=>{
    for (const mode of ["near","far","isolated","heard"]) {
        const c=await battle(axes[0])
        c.hit(1)
        assert.ok(c.actor.srdBerserk)
        c.target.position.x=15
        const ally=c.add("ally",mode==="far"?16:3,2)
        if (mode==="isolated" || mode==="heard") {
            ally.hidden=true
            if (mode==="isolated") ally.srdSilenced=true
        }
        c.turn()
        assert.equal(!!c.actor.srdBerserk,mode==="near" || mode==="heard",mode)
        if(mode==="near") assert.equal(ally.currentHP,144)
    }
})

check("another weapon has disadvantage when an enemy is perceived in 60 feet, exactly one of sight and sound suffices",async()=>{
    for (const mode of ["near","far","deaf","silent","axe","unattuned"]) {
        const c=await battle(axes[0],{extras:[await item("shortsword")],patch:{attuned:mode!=="unattuned"}})
        const other=c.actor.actions.find(a=>a.sourceId===c.hero.items[1].id && a.type==="attack" && a.actionSlot==="action")
        assert.ok(other)
        const ally=c.add("ally",2,3)
        c.target.position.x=mode==="far"?15:14
        if (mode==="deaf" || mode==="silent") c.target.srdSilenced=true
        if (mode==="silent") c.target.hidden=true
        assert.ok(c.strike(mode==="axe"?c.attack:other,ally))
        assert.equal(!!c.mode.disadvantage,["near","deaf"].includes(mode),mode)
    }
})

check("Remove Curse breaks the link once, ends the frenzy, clamps HP and prevents further curse saves",async()=>{
    const c=await battle(axes[0])
    const {state,actor,sim,roller,roundStats}=c
    c.hit(1)
    assert.ok(actor.srdBerserk)
    actor.currentHP=actor.maxHP
    const caster=fighter("mage","party",["remove-curse"],{position:{x:2,y:3}})
    caster.engaged=true
    caster.actionSlotsRemaining=1
    state.combatants.push(caster)
    const remove=caster.actions.find(a=>a.srd?.key==="remove-curse")
    assert.ok(remove && sim.resolveTurnAction(state,caster,remove,roller,roundStats))
    assert.equal(caster.spellSlots[3].value,1)
    assert.ok(!actor.srdBerserk)
    assert.equal(actor.maxHP,90)
    assert.equal(actor.currentHP,90)
    caster.actionSlotsRemaining=1
    assert.ok(!sim.resolveTurnAction(state,caster,remove,roller,roundStats))
    c.hit(1)
    assert.ok(!actor.srdBerserk)
    assert.ok(c.strike())
    assert.equal(c.target.currentHP,145)
    assert.equal(JSON.stringify(c.hero),c.source)
})

check("berserk follows the scene route, opens a normal door and cannot cross a solid transparent wall",async()=>{
    const {captureScene,createSceneRuntime}=await import("../../scripts/scene/scene.mjs")
    const {attachWorld}=await import("../../scripts/combat/scene-combat.mjs")
    for(const door of [0,1,2]) {
        const c=await battle()
        const {actor,state,target}=c
        target.position={x:10,y:2}
        const friend=c.add("friend",6,2)
        const wall={id:"wall",c:[400,0,400,500],move:20,sight:0,door,ds:0,sound:0}
        state.scene=captureScene({id:"frenzy",width:1400,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
            walls:[wall],environment:{globalLight:{enabled:true,bright:true}}})
        state.world=createSceneRuntime(state.scene)
        for (const t of state.combatants) attachWorld(state,t)
        state.world.setTokens(state.combatants)
        c.hit(1)
        assert.ok(c.turn())
        assert.equal(friend.currentHP,door===1?144:150,"door "+door)
        if (door===1) assert.equal(state.world.doors.get("wall"),true)
        else assert.ok(actor.position.x<4)
        assert.equal(wall.ds,0)
    }
})

check("prepared axe bonus stacks with independent HP adjustments without duplicating a transfer",async()=>{
    for (const [max,other,expected] of [[105,10,105],[100,10,105],[95,0,95],[105,0,105],[85,-10,85],[80,-10,85]]) {
        const c=await battle(axes[0],{change:(i,h)=>{
            h._source={system:{attributes:{hp:{max:90}}}}
            h.system.attributes.hp.max=max
            h.system.attributes.hp.value=Math.min(90,max)
            if (other) h.effects=[{changes:[{key:"system.attributes.hp.max",value:String(other),mode:2}]}]
        }})
        assert.equal(c.actor.maxHP,expected,max+"-"+other)
    }
})

check("Greater Restoration can break the axe attunement and does not spend a second slot on the same effect",async()=>{
    const c=await battle()
    const {state,actor,sim,roller,roundStats}=c
    c.hit(1)
    const mage=fighter("restorer","party",["greater-restoration"],{position:{x:2,y:3}})
    mage.engaged=true
    mage.actionSlotsRemaining=1
    state.combatants.push(mage)
    const action=mage.actions.find(a=>a.srd?.key==="greater-restoration")
    assert.ok(action && sim.resolveTurnAction(state,mage,action,roller,roundStats))
    assert.ok(!actor.srdBerserk)
    assert.equal(actor.maxHP,90)
    assert.equal(mage.spellSlots[5].value,1)
    mage.actionSlotsRemaining=1
    assert.ok(!sim.resolveTurnAction(state,mage,action,roller,roundStats))
    assert.equal(mage.spellSlots[5].value,1)
})
