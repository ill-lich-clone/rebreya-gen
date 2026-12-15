import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {imported,trial,opponent} from "../../tools/combat-origin-context.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"

const check=existsSync(packDirectory)?test:test.skip
let docs
async function loadout(key,{patch={},level=5,classId="fighter",extra=[],change=()=>{},allies=[]}={}) {
    docs ??= (await readPacks(["items"])).items
    const item=structuredClone(docs.find(i=>i.system.identifier===key))
    item.id=item._id
    item._stats={compendiumSource:"Compendium.dnd5e.items.Item."+item._id}
    Object.assign(item.system,{equipped:true,identified:true,attuned:true,proficient:1,quantity:1},patch)
    change(item)
    const actor=imported({id:"actor",type:"character",name:"test",
        items:[item,{type:"class",system:{identifier:classId,levels:level}},...extra],
        system:{details:{level},attributes:{prof:3,hp:{value:75,max:75}},abilities:{str:{mod:2},dex:{mod:1}}}})
    const c=trial(actor,allies)
    const options=actor.actions.filter(a=>a.sourceId===item.id && !a.disabled)
    const strike=options.find(a=>a.type==="attack" && a.tags.includes("melee") && a.actionSlot==="action")
    c.roller.die=()=>3
    const hit=(kind="humanoid",roll=15,action=strike)=>{
        c.target.srd={...c.target.srd,kind}
        c.roller.d20Result=()=>({value:roll,rolls:[roll],mode:"normal"})
        const hp=c.target.currentHP
        c.sim.resolveAttackDamage(c.state,actor,c.target,action,c.roller,c.roundStats,action.attacks[0])
        return hp-c.target.currentHP
    }
    return {...c,item,options,strike,damage:hit}
}

check("the extra Dragon Slayer dice apply once to a dragon on a hit and double on a critical",async()=>{
    const c=await loadout("dragon-slayer-longsword")
    assert.deepEqual(c.options.map(a=>a.type),["attack"])
    assert.equal(c.damage("dragon",1),0)
    assert.equal(c.damage("humanoid"),6)
    assert.equal(c.damage("dragon"),15)
    assert.equal(c.damage("dragon",20),27)
    const changed=await loadout("dragon-slayer-longsword",{change:i=>{
        const rider=Object.values(i.system.activities).find(a=>a.type==="damage")
        Object.assign(rider.damage.parts[0],{number:4,denomination:6,bonus:"2"})
    }})
    assert.equal(changed.damage("dragon"),20)
    const unrelated=await loadout("dragon-slayer-longsword",{change:i=>i._stats.compendiumSource="Compendium.world.other.Item."+i.id})
    assert.equal(unrelated.damage("dragon"),6)
})

check("Giant Slayer uses the weapon's damage type and requires a failed DC 15 Strength save to knock prone",async()=>{
    const c=await loadout("giant-slayer-handaxe")
    assert.ok(!c.options.some(a=>a.type==="save"))
    c.roller.d20=()=>15
    assert.equal(c.damage("giant"),12)
    assert.ok(!c.target.conditions.some(p=>p.id==="prone"))
    c.roller.d20=()=>14
    assert.equal(c.damage("dragon"),6)
    assert.ok(!c.target.conditions.some(p=>p.id==="prone"))
    c.target.position.x=5
    assert.equal(c.damage("giant",15,c.options.find(a=>a.tags.includes("ranged"))),12)
    assert.ok(c.target.conditions.some(p=>p.id==="prone"))
})

check("Holy Avenger needs a qualifying owner, attunement, and a fiend or undead target",async()=>{
    for(const [classId,patch] of [["wizard",{}],["paladin",{attuned:false}],["paladin",{magicAvailable:false}]]) {
        const c=await loadout("holy-avenger-longsword",{classId,patch})
        assert.equal(c.strike.attackBonus,5)
        assert.equal(c.damage("undead"),5)
        assert.ok(!c.strike.tags.includes("magicWeapon"))
    }
    for (const options of [{classId:"paladin"},{classId:"rogue",extra:[{id:"umd",type:"feat",
        _stats:{compendiumSource:"Compendium.dnd5e.classfeatures.Item.NqWyHE7Rpw9lyKWu"},system:{}}]}]) {
        const c=await loadout("holy-avenger-longsword",options)
        assert.deepEqual(c.options.map(a=>a.type),["attack"])
        assert.equal(c.strike.attackBonus,8)
        assert.equal(c.damage("giant"),8)
        assert.equal(c.damage("fiend"),14)
        assert.equal(c.damage("undead",20),23)
    }
})

check("the drawn Holy Avenger protects nearby allies only from magical saves at 10 or 30 feet",async()=>{
    for(const [level,feet] of [[16,10],[17,30]]) {
        const ally=opponent("ally",2+feet/5)
        ally.team="party"
        const c=await loadout("holy-avenger-longsword",{classId:"paladin",level,allies:[ally]})
        c.start()
        const protectedSave=(actor,tags=["spell"])=>{
            const mode={}
            srdEvent({...c,actor},"saveMode",{mode,ability:"dex",action:{tags},caster:c.target})
            return !!mode.advantage
        }
        assert.ok(protectedSave(c.actor))
        assert.ok(protectedSave(ally))
        assert.ok(!protectedSave(c.target))
        assert.ok(!protectedSave(ally,["attack"]))
        ally.position.x++
        assert.ok(!protectedSave(ally))
        c.actor.srdDropped=new Set([c.item.id])
        assert.ok(!protectedSave(c.actor))
    }
})

check("Frost Brand protects its holder and has unlimited normal attacks without spending its extinguish use",async()=>{
    const c=await loadout("frost-brand-longsword")
    assert.equal(c.strike.costs.length,0)
    assert.equal(c.strike.uses,0)
    assert.equal(c.damage(),8)
    assert.equal(c.damage(),8)
    c.hit(11,"fire","save")
    assert.equal(c.actor.currentHP,70)
    c.actor.srdDropped=new Set([c.item.id])
    c.hit(11,"fire","save")
    assert.equal(c.actor.currentHP,59)
    assert.equal(c.actor.resourcesUsed,0)
    const raw=await loadout("frost-brand-longsword",{patch:{attuned:false}})
    assert.equal(raw.damage(),5)
    raw.hit(11,"fire","save")
    assert.equal(raw.actor.currentHP,64)
    const changed=await loadout("frost-brand-longsword",{change:i=>{
        i.system.uses.max="6"
        Object.values(i.system.activities)[0].consumption.targets[0].value="2"
    }})
    assert.equal(changed.strike.costs[0].remaining,6)
    assert.equal(changed.strike.costs[0].cost,2)
})

check("Flame Tongue requires an audible bonus command and only the lit owner's hits gain fire",async()=>{
    const c=await loadout("flame-tongue-longsword")
    const toggle=c.options.find(a=>a.actionSlot==="bonus")
    assert.ok(toggle)
    assert.equal(c.options.filter(a=>a.type==="attack").length,1)
    assert.equal(c.damage(),5)
    c.actor.srdSilenced=true
    assert.ok(!c.cast(toggle))
    c.actor.srdSilenced=false
    assert.equal(c.sim.chooseAction(c.state,c.actor,{slot:"bonus",phase:"preAction"}),toggle)
    assert.ok(c.cast(toggle))
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.damage(),11)
    assert.equal(c.damage("giant",20),20)
    assert.ok(!c.cast(toggle))
    assert.equal(c.actor.resourcesUsed,0)
    c.actor.bonusSpent=false
    assert.equal(c.sim.chooseAction(c.state,c.actor,{slot:"bonus",phase:"preAction"}),null)
    assert.ok(c.cast(toggle))
    assert.equal(c.damage(),5)
    const unbound=await loadout("flame-tongue-longsword",{patch:{attuned:false}})
    assert.equal(unbound.options.length,1)
    assert.equal(unbound.damage(),5)
})

check("a Scimitar of Speed permits exactly one bonus strike even before a spell or after a non-attack action",async()=>{
    const c=await loadout("scimitar-of-speed")
    const bonus=c.options.find(a=>a.actionSlot==="bonus")
    assert.ok(bonus)
    assert.equal(bonus.attacks.length,1)
    assert.equal(c.sim.chooseAction(c.state,c.actor,{slot:"bonus",phase:"preAction"}),bonus)
    assert.equal(c.sim.chooseAction(c.state,c.actor,{slot:"bonus",phase:"postAction",afterAction:{type:"heal"}}),bonus)
    assert.ok(c.cast(bonus))
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.ok(!c.cast(bonus))
    const unbound=await loadout("scimitar-of-speed",{patch:{attuned:false}})
    assert.ok(!unbound.options.some(a=>a.actionSlot==="bonus"))
    assert.equal(unbound.damage(),5)
})

check("a Dwarven Thrower returns and its ranged damage depends on the actual creature",async()=>{
    const dwarf={id:"race",type:"race",system:{identifier:"hill-dwarf"}}
    const c=await loadout("dwarven-thrower",{extra:[dwarf]})
    assert.equal(c.options.length,2)
    assert.equal(c.strike.range,5)
    assert.equal(c.damage("giant"),8)
    const ranged=c.options.find(a=>a.tags.includes("ranged"))
    assert.equal(ranged.range,60)
    assert.equal(ranged.srd.normalRange,20)
    assert.equal(ranged.attackBonus,8)
    c.target.position.x=5
    assert.equal(c.damage("giant",15,ranged),14)
    assert.equal(c.damage("dragon",15,ranged),11)
    assert.equal(c.actor.resourcesUsed,0)
    const other=await loadout("dwarven-thrower")
    assert.equal(other.options.length,1)
    assert.equal(other.damage("giant"),5)
})

function night(c,lights=[]) {
    const {state}=c
    const scene=state.scene=captureScene({id:"night",width:3200,height:800,lights,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:false}}})
    const world=state.world=createSceneRuntime(scene)
    for (const a of state.combatants) attachWorld(state,a)
    world.setTokens(state.combatants)
    return {world,other:createSceneRuntime(scene),scene}
}
const point=x=>({position:{x,y:2}})
check("Flame Tongue carries its bright and dim radii through the scene without leaking to another battle",async()=>{
    const c=await loadout("flame-tongue-longsword")
    const {world,scene,other}=night(c)
    const before=JSON.stringify(scene)
    const toggle=c.options.find(a=>a.actionSlot==="bonus")
    assert.equal(world.illumination(point(3)),"dark")
    assert.ok(c.cast(toggle))
    assert.equal(world.illumination(point(9)),"bright")
    assert.equal(world.illumination(point(15)),"dim")
    assert.equal(world.illumination(point(20)),"dark")
    assert.equal(other.illumination(point(3)),"dark")
    c.actor.position.x=23
    srdEvent(c,"move")
    assert.equal(world.illumination(point(3)),"dark")
    assert.equal(world.illumination(point(24)),"bright")
    c.actor.bonusSpent=false
    assert.ok(c.cast(toggle))
    assert.equal(world.illumination(point(24)),"dark")
    assert.equal(JSON.stringify(scene),before)
})

check("drawing Frost Brand can remove several ordinary flames for one use without spending either combat action",async()=>{
    for(const mode of ["benefit","spent","also-blind","attunement","other-source"]) {
        const c=await loadout("frost-brand-longsword",{patch:{attuned:mode!=="attunement"},
            change:i=>{if(mode==="spent") i.system.uses.spent=1}})
        const {actor,target}=c
        const light=(id,x,type="torch")=>({id,x,y:250,config:{bright:15,animation:{type}}})
        const lights=[light("A",250),light("B",350),light("far",1250)]
        if (mode==="other-source") lights.push(light("magic",250,"none"))
        const {scene,world,other}=night(c,lights)
        const before=JSON.stringify(scene)
        if (mode!=="also-blind") actor.senses.darkvision=60
        assert.ok(world.canSee(target,actor))
        srdEvent(c,"start")
        const used=mode==="benefit"
        assert.deepEqual([...world.extinguished].sort(),used?["A","B"]:[])
        assert.equal(actor.resourcesUsed,Number(used))
        assert.equal(actor.bonusSpent,false)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(world.canSee(target,actor),!used)
        assert.equal(other.extinguished.size,0)
        assert.equal(JSON.stringify(scene),before)
        assert.ok(c.sim.isActionAvailable(c.strike,c.state.options,actor))
        if (used) {
            world.setFlame("A",true)
            c.state.srdTurn++
            srdEvent(c,"start")
            assert.ok(!world.extinguished.has("A"))
            assert.equal(actor.resourcesUsed,1)
        }
    }
})

check("only a Foundry-inserted base part is skipped, even when all actual dice match",async()=>{
    for (const prepared of [false,true]) {
        const c=await loadout("frost-brand-shortsword",{change:item=>{
            const a=item.system.activities.dnd5eactivity000
            a.damage.parts.push(structuredClone(item.system.damage.base))
            if (prepared) a.damage.parts.unshift({...item.system.damage.base,base:true,locked:true})
        }})
        assert.deepEqual(c.strike.attacks[0].damageParts.map(p=>p.type),["piercing","cold","piercing"])
        assert.equal(c.damage(),11)
    }
    const c=await loadout("flame-tongue-longsword",{change:item=>{
        for (const a of Object.values(item.system.activities))
            a.damage.parts.unshift({...item.system.damage.base,base:true,locked:true})
    }})
    assert.ok(c.cast(c.options.find(a=>a.actionSlot==="bonus")))
    assert.equal(c.damage(),11)
})

check("a prepared +3 attack label and configured roll cannot restore an ineligible item's magic",async()=>{
    const c=await loadout("dwarven-thrower",{change:i=>{
        const a=i.system.activities.dnd5eactivity000
        a.labels={damages:[{formula:"1d8 + 5",damageType:"bludgeoning"}],modifier:"+8"}
        a.getAttackData=()=>({parts:["8"]})
    }})
    assert.equal(c.strike.attackBonus,5)
    assert.equal(c.damage(),5)
})

check("dropping a lit blade extinguishes the item and retrieving it cannot restore the extra damage",async()=>{
    const {dropObject,recoverObject}=await import("../../scripts/srd/objects.mjs")
    const c=await loadout("flame-tongue-longsword")
    c.start()
    const toggle=c.options.find(a=>a.actionSlot==="bonus")
    assert.ok(c.cast(toggle))
    dropObject(c,c.actor,c.actor.srd.heldObjects[0])
    assert.equal(c.state.srdZones.length,0)
    recoverObject(c)
    assert.ok(c.actor.actions.includes(toggle))
    assert.equal(c.damage(),5)
    c.actor.bonusSpent=false
    assert.ok(c.cast(toggle))
    assert.equal(c.damage(),11)
})
