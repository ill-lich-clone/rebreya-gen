import {activeItems,activeProperty} from "./combat-active-items.mjs"
import {woundingSword,strikeMace,chargedStaff,markedWeapon,specialWeapon,cursedEdge} from "./combat-weapon-checks.mjs"
import {mobilityItems,checkMobility} from "./combat-item-mobility.mjs"
import {reactionItems,checkReactions} from "./combat-item-reactions.mjs"
import {sensoryGear,checkSenses} from "./combat-item-senses.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {resolveSrdAction,srdTargets} from "../scripts/srd/effects.mjs"
import {profileFor} from "../scripts/srd/summon-catalog.mjs"
import {companionTurns} from "../scripts/srd/summon-control.mjs"
import {settleFalls} from "../scripts/srd/falling.mjs"
import assert from "node:assert/strict"
import {isDeepStrictEqual} from "node:util"
import {CombatActionModel} from "../scripts/combat-simulator.mjs"
import {imported,trial,record} from "./combat-origin-context.mjs"
import {save} from "../scripts/srd/core.mjs"
import {checkMode} from "../scripts/srd/checks.mjs"
import {getArmorClass,mageArmorClass} from "../scripts/srd/armor.mjs"
import {startEncounter} from "../scripts/combat/scene-combat.mjs"
import {aquaticRespiration} from "../scripts/scene/water.mjs"

const bonus=/[+-]([123])$/
const healing=new Map([["potion-of-healing",8],["potion-of-greater-healing",16],
    ["potion-of-superior-healing",32],["potion-of-supreme-healing",50]])
const defenses=new Map([
    ["ring-of-protection",[1,1]],["cloak-of-protection",[1,1]],["stone-of-good-luck-luckstone",[0,1]],
    ["ioun-stone-of-protection",[1,0]],["bracers-of-defense",[2,0]],["staff-of-power",[2,2]]
])
const resistant=new Map([["boots-of-the-winterlands","cold"],["ring-of-warmth","cold"],["cloak-of-arachnida","poison"],
    ["staff-of-fire","fire"],["staff-of-frost","cold"]])
for (const t of ["acid","cold","fire","force","lightning","necrotic","poison","psychic","radiant","thunder"])
    resistant.set("ring-of-"+t+"-resistance",t)

const itemScores=new Map([["headband-of-intellect","int"],["amulet-of-health","con"],
    ["ioun-stone-of-agility","dex"],["ioun-stone-of-fortitude","con"],["ioun-stone-of-insight","wis"],
    ["ioun-stone-of-intellect","int"],["ioun-stone-of-leadership","cha"],["ioun-stone-of-strength","str"]])
const giantScores={hill:21,stone:23,frost:23,fire:25,cloud:27,storm:29}
const giantType=/^(?:belt|potion)-of-(\w+)-giant-strength$/
const protective=new Set([
    "brooch-of-shielding","periapt-of-health","periapt-of-proof-against-poison","periapt-of-wound-closure","cloak-of-displacement",
    "mantle-of-spell-resistance","spellguard-shield","goggles-of-night","ring-of-swimming","necklace-of-adaptation",
    "ring-of-feather-falling"
])
const tiered=[
    ["holy-avenger-",3,"undead",6],["dragon-slayer-",1,"dragon",9],["giant-slayer-",1,"giant",6],
    ["flame-tongue-",0,"humanoid",6],["frost-brand-",0,"humanoid",3],
    ["scimitar-of-speed",2,"humanoid",0],["dwarven-thrower",3,"giant",6]
]
function senses(doc) {
    return checkSenses(doc,carrier)
}

function movementGear(doc) {
    return checkMobility(doc,carrier)
}

function defensiveReaction(doc) {
    return checkReactions(doc,carrier)
}

function scenario(doc) {
    const s=doc.system, key=s.identifier
    if (s.source?.rules==="2024") return
    if (activeItems.has(key)) return activeProperty
    if (key==="dragon-scale-mail") return dragonScale
    if (key==="elven-chain" || key==="glamoured-studded-leather") return namedArmor
    if (key==="staff-of-the-python" || key==="ring-of-djinni-summoning") return summonDevice
    if (key.startsWith("figurine-of-wondrous-power-")) return figurineDevice
    if (/^(?:bag-of-tricks-|elemental-gem-|.*-horn-of-valhalla$|.*-of-(?:commanding|controlling)-.*-elementals$)/.test(key)) return tableDevice
    if (mobilityItems.has(key)) return movementGear
    if (reactionItems.has(key)) return defensiveReaction
    if (sensoryGear.has(key)) return senses
    if (healing.has(key)) return potion
    if (/^potion-of-(?:[a-z]+-resistance|speed|invisibility|heroism|water-breathing|flying|growth|diminution)$/.test(key)) return boostPotion
    if (key.endsWith("-armor-of-resistance")) return resistanceArmor
    if (key==="gloves-of-missile-snaring") return missileGloves
    if (/^wand-of-the-war-mage-[123]$/.test(key)) return wandAim
    if (key==="bracers-of-archery") return bowAim
    if (key==="gloves-of-swimming-and-climbing" || key==="boots-of-striding-and-springing" || key==="ring-of-free-action") return travel
    if (itemScores.has(key)) return abilitySave
    if (doc.type==="weapon" && (key==="staff-of-power" || key==="staff-of-withering")) return chargedStaff
    if (defenses.has(key) || resistant.has(key)) return passive
    if (protective.has(key)) return protection
    if (giantType.test(key) || key==="gauntlets-of-ogre-power") return giantStrength
    if (doc.type==="weapon" && key.endsWith("-of-wounding")) return woundingSword
    if (doc.type==="weapon" && (key==="mace-of-disruption" || key==="mace-of-smiting")) return strikeMace
    if (doc.type==="weapon" && (key==="oathbow" || key==="dagger-of-venom")) return markedWeapon
    if (doc.type==="weapon" && ["mace-of-terror","javelin-of-lightning","hammer-of-thunderbolts"].includes(key)) return specialWeapon
    if (doc.type==="weapon" && ["berserker-battleaxe","berserker-handaxe","berserker-greataxe","vorpal-longsword","vorpal-greatsword","vorpal-scimitar"].includes(key)) return cursedEdge
    if (doc.type==="weapon" && key.startsWith("nine-lives-stealer-")) return chargedBlade
    if (doc.type==="weapon" && /-of-(?:life-stealing|sharpness)$/.test(key)) return naturalBlade
    if (doc.type==="weapon" && key.startsWith("vicious-")) return criticalHit
    if (doc.type==="weapon" && tiered.some(([prefix])=>key.startsWith(prefix))) return enchantedWeapon
    if (doc.type==="equipment" && /^(adamantine|mithral)-/.test(key)) return specialArmor
    if (!bonus.test(key)) return
    if (doc.type==="consumable" && s.type?.value==="ammo" && s.magicalBonus) return ammunition
    if (doc.type==="weapon" && (s.damage?.base?.number || s.type?.baseItem==="blowgun") && s.magicalBonus) return weapon
    if (doc.type==="equipment" && s.armor?.magicalBonus) return armor
}

function carrier(doc,patch={},ammo=null,prepared=null,owner="wizard",traits=null) {
    const item=structuredClone(doc)
    item.id=item._id
    item._stats={...item._stats,compendiumSource:"Compendium.dnd5e.items.Item."+item.id}
    const s=item.system
    Object.assign(s,{quantity:healing.has(s.identifier)?2:1,proficient:1,equipped:true,attuned:true,identified:true},patch)
    const items=[item,{type:"class",system:{identifier:owner,levels:5}}]
    if (owner==="dwarf") items.push({type:"race",system:{identifier:"hill-dwarf"}})
    if (Array.isArray(ammo)) items.push(...ammo)
    else if (ammo) items.push(ammo)
    else if (s.ammunition?.type) items.push({id:"ammo",type:"consumable",system:{quantity:4,type:{value:"ammo",subtype:s.ammunition.type}}})
    const system={details:{level:5},
        attributes:{prof:3,hp:{value:100,max:100},ac:{calc:"default"},spellcasting:"int",movement:{walk:30,units:"ft"}},
        abilities:Object.fromEntries(["str","dex","con","int","wis","cha"].map(k=>[k,{value:14,mod:2}]))}
    if (traits) system.traits=traits
    // Model the totals a prepared dnd5e Actor exposes without running a live world.
    const actor={id:"probe",type:"character",name:"Проверка",items,system}
    if (prepared) {
        actor._source={system:{traits:{dr:{value:[]}}}}
        system.attributes.ac.value=prepared.ac
        for (const a of Object.values(system.abilities)) a.save={value:2+(prepared.save || 0)}
        if (prepared.resistance) system.traits={dr:{value:new Set([prepared.resistance])}}
        s.magicAvailable=prepared.attuned ?? true
        if (s.magicAvailable && s.armor?.magicalBonus) s.armor.value=Number(s.armor.value)+Number(s.armor.magicalBonus)
    }
    return imported(actor)
}

const actionFor=(c,doc,type)=>c.actions.find(a=>a.sourceId===doc._id && a.type===type && a.executable && !a.disabled)
function weapon(doc) {
    const n=Number(bonus.exec(doc.system.identifier)[1])
    const c=carrier(doc)
    const action=actionFor(c,doc,"attack")
    assert.ok(action?.tags.includes("magicWeapon"),"Нет магической атаки")
    assert.equal(action.attackBonus,5+n)
    const {target,roller,cast}=trial(c)
    target.AC=15+n
    target.resistances=[action.damageType]
    target.srd={magicBypass:{dr:true}}
    roller.d20Result=()=>({value:10,rolls:[10],mode:"normal"})
    roller.die=()=>3
    assert.ok(cast(action))
    assert.equal(target.maxHP-target.currentHP,baseDamage(doc)+2+n)
    const thrown=doc.system.type?.baseItem==="dart"
    assert.equal(c.resourcesUsed,thrown || doc.system.ammunition?.type ? 1 : 0)
    if (thrown) assert.equal(c.pools["quantity:"+doc._id],0)
    if (doc.system.ammunition?.type) assert.equal(c.pools["quantity:ammo"],3)
    assert.equal(actionFor(carrier(doc,{equipped:false}),doc,"attack"),undefined)
    return "damage"
}

function potion(doc) {
    const actor=carrier(doc)
    actor.currentHP=5
    const {roller,cast}=trial(actor)
    const action=actionFor(actor,doc,"heal")
    assert.ok(action?.tags.includes("potion"))
    roller.die=()=>3
    assert.ok(cast(action))
    assert.equal(actor.currentHP,5+healing.get(doc.system.identifier))
    assert.equal(actor.pools["quantity:"+doc._id],1)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actionFor(carrier(doc,{quantity:0}),doc,"heal"),undefined)
    return "healing"
}

function attackDefense(actor,expected) {
    assert.equal(actor.AC,expected)
    const ctx=trial(actor)
    const action=new CombatActionModel({type:"attack",name:"Контроль",tags:["weaponAttack","melee"],
        damageFormula:"7",attackBonus:0,damageType:"bludgeoning"})
    // Use +5 to keep both rolls below a natural 20 even for AC 21.
    for (const delta of [-1,0]) {
        const d20=expected-5+delta
        ctx.roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        ctx.sim.resolveAttackDamage(ctx.state,ctx.target,actor,action,ctx.roller,ctx.roundStats,
            {...action.attacks[0],attackBonus:5})
        assert.equal(actor.currentHP,actor.maxHP-(delta===0?7:0))
    }
    assert.equal(actor.resourcesUsed,0)
}

function armor(doc) {
    const actor=carrier(doc)
    const n=Number(bonus.exec(doc.system.identifier)[1])
    const s=doc.system
    const shield=s.type.value==="shield"
    const base=Number(s.armor.value)+(shield?12:s.type.value==="heavy"?0:2)
    attackDefense(actor,base+n)
    const live=carrier(doc,{},null,{ac:base+n})
    assert.equal(live.AC,actor.AC)
    if (shield) assert.equal(mageArmorClass(live),15+Number(s.armor.value)+n)
    if (shield) assert.equal(mageArmorClass(actor),15+Number(s.armor.value)+n)
    assert.equal(carrier(doc,{equipped:false}).AC,12)
    return "defense"
}

function namedArmor(doc) {
    const elven=doc.system.identifier==="elven-chain"
    const ac=elven?16:15
    const patch={proficient:doc.system.proficient}
    const traits={armorProf:{value:[]}}
    for (const prepared of [null,{ac}]) {
        const actor=carrier(doc,patch,null,prepared,"wizard",traits)
        attackDefense(actor,ac)
        assert.equal(!!actor.srd.untrainedArmor,!elven)
    }
    const removed=carrier(doc,{...patch,equipped:false},null,null,"wizard",traits)
    attackDefense(removed,12)
    assert.ok(!removed.srd.untrainedArmor)
    return "defense"
}

function abilitySave(doc) {
    const key=doc.system.identifier
    const ability=itemScores.get(key)
    const gain=key.startsWith("ioun-stone-") ? 1 : 2
    assert.equal(doc.system.attunement,"required")
    for(const patch of [{},{equipped:false},{quantity:0},{identified:false},{attuned:false},{magicAvailable:false}]) {
        const actor=carrier(doc,patch)
        const ctx=trial(actor)
        const active=!Object.keys(patch).length
        const delta=active ? gain : 0
        assert.equal(actor.abilityMods[ability],2+delta)
        assert.equal(actor.saveBonuses[ability],2+delta)
        assert.equal(actor.maxHP,100+(ability==="con" ? 5*delta : 0))
        assert.equal(actor.srd.spellDC,13+(ability==="int" ? delta : 0))
        assert.equal(actor.AC,12+(ability==="dex" ? delta : 0))
        ctx.roller.d20=()=>10
        const attempt={...ctx,actor:ctx.target,action:{type:"save",tags:[]}}
        assert.equal(!!save(attempt,actor,ability,12+gain),active)
        assert.ok(!save(attempt,actor,ability,13+gain))
        assert.equal(actor.resourcesUsed,0)
    }
    return "defense"
}

function wandAim(doc) {
    const grade=Number(doc.system.identifier.at(-1))
    assert.equal(doc.system.attunement,"required")
    const strike=new CombatActionModel({type:"attack",tags:["spell","rsak","ranged"],
        attackBonus:5,range:100,damageFormula:"9",damageType:"force"})
    for (const patch of [{},{attuned:false},{equipped:false},{magicAvailable:false},{quantity:0}]) {
        const actor=carrier(doc,patch)
        const {sim,state,roller,roundStats,target,start}=trial(actor)
        target.position.x=6
        start()
        state.world={...state.world,cover:()=>2}
        const active=!Object.keys(patch).length
        const expected=active ? (14+grade)/20 : .6
        assert.equal(sim.estimatedAttackChance(state,actor,target,strike,true),expected)
        roller.d20Result=()=>({value:7-grade,rolls:[7-grade]})
        sim.resolveAttackDamage(state,actor,target,strike,roller,roundStats)
        assert.equal(target.currentHP,active?141:150)
        assert.equal(actor.resourcesUsed,0)
    }
    return "attack"
}

function bowAim(doc) {
    assert.equal(doc.system.attunement,"required")
    const weapon={id:"bow",name:"Проверка",type:"weapon",system:{quantity:1,equipped:true,proficient:0,
        type:{value:"martialR",baseItem:"longbow"},range:{value:60,units:"ft"},properties:["amm"],
        damage:{base:{number:1,denomination:8,types:["piercing"]}},activities:{
            bow:{_id:"bow",type:"attack",activation:{type:"action"},attack:{type:{value:"ranged",classification:"weapon"}},
                damage:{includeBase:true,parts:[]}}}}}
    for (const patch of [{},{attuned:false},{equipped:false},{magicAvailable:false},{quantity:0}]) {
        const actor=carrier(doc,patch,weapon)
        const {sim,state,roller,roundStats,target}=trial(actor)
        target.position.x=6
        const bow=actor.actions.find(a=>a.sourceId==="bow")
        const active=!Object.keys(patch).length
        assert.equal(bow.attackBonus,active?5:2)
        roller.d20Result=()=>({value:7,rolls:[7]})
        sim.resolveAttackDamage(state,actor,target,bow,roller,roundStats,bow.attacks[0])
        assert.equal(target.currentHP,active?144:150)
        assert.equal(actor.resourcesUsed,0)
    }
    return "attack"
}

function missileGloves(doc) {
    assert.equal(doc.type,"equipment")
    assert.equal(doc.system.attunement,"required")
    const shot=new CombatActionModel({type:"attack",name:"Проверка",attackBonus:40,range:60,
        damageFormula:"12",damageType:"piercing",tags:["ranged","weaponAttack","projectile"]})
    const fire=(actor,amount)=>{
        const {sim,state,target,roller,roundStats}=trial(actor)
        const hp=actor.currentHP
        const shoot=()=>assert.ok(sim.resolveAttackDamage(state,target,actor,shot,roller,roundStats,
            {...shot.attacks[0],damageFormula:String(amount),damageParts:[{formula:String(amount),type:"piercing"}]}))
        shoot()
        const lost=hp-actor.currentHP
        assert.equal(target.currentHP,150)
        assert.equal(actor.resourcesUsed,0)
        if (!actor.reactionAvailable) {
            shoot()
            assert.equal(hp-actor.currentHP,lost+amount)
        }
        return lost
    }
    const one=carrier(doc),two=carrier(doc)
    assert.equal(fire(one,12),7)
    assert.ok(!one.reactionAvailable && two.reactionAvailable)
    assert.equal(fire(two,3),0)
    assert.ok(!two.reactionAvailable)
    for (const patch of [{equipped:false},{attuned:false},{magicAvailable:false},{quantity:0},{identified:false}]) {
        const off=carrier(doc,patch)
        assert.equal(fire(off,12),12)
        assert.ok(off.reactionAvailable)
    }
    return "defense"
}

function dragonScale(doc) {
    assert.equal(doc.system.attunement,"required")
    for (const attuned of [true,false]) {
        const ac=attuned?17:16
        attackDefense(carrier(doc,{attuned}),ac)
        const prepared=carrier(doc,{attuned,magicAvailable:attuned},null,{ac,attuned})
        attackDefense(prepared,ac)
        assert.equal(!!prepared.srd.wards?.dragonScale,attuned)
    }
    const red=structuredClone(doc)
    red.flags={"rebreya-gen":{dragonType:"red"}}
    const a=carrier(red),c=trial(a)
    c.hit(11,"fire","save")
    assert.equal(a.currentHP,95)
    c.hit(11,"cold","save")
    assert.equal(a.currentHP,84)
    for(const patch of [{equipped:false},{identified:false},{attuned:false},{quantity:0},{magicAvailable:false}]) {
        const b=carrier(red,patch)
        assert.ok(!b.srd.wards?.dragonScale && !b.srd.wards?.resistanceArmor)
    }
    return "defense"
}

function resistanceArmor(doc) {
    assert.equal(doc.type,"equipment")
    assert.equal(doc.system.attunement,"required")
    assert.ok(doc.system.description.value.includes("tables.RollTable.VRqG3F72ebgNHyVR]"))
    const types="acid cold fire force lightning necrotic poison psychic radiant thunder".split(" ")
    const c=carrier(doc),ward=c.srd.wards?.resistanceArmor
    assert.equal(ward?.origin,doc._id)
    assert.equal(ward.mode,"automatic")
    assert.ok(types.includes(ward.rolled))
    const {hit}=trial(c)
    hit(11,ward.rolled,"save")
    assert.equal(c.currentHP,95)
    hit(11,types.find(t=>t!==ward.rolled),"save")
    assert.equal(c.currentHP,84)
    assert.equal(c.resourcesUsed,0)
    for (const patch of [{equipped:false},{attuned:false},{identified:false},{quantity:0},{magicAvailable:false}]) {
        const absent=carrier(doc,patch)
        trial(absent).hit(11,ward.rolled,"save")
        assert.equal(absent.currentHP,89)
        assert.ok(!absent.srd.wards?.resistanceArmor)
        assert.equal(absent.resourcesUsed,0)
    }
    return "defense"
}

function passive(doc) {
    const key=doc.system.identifier
    const resistance=resistant.get(key)
    const [ac,save]=defenses.get(key) ?? [0,0]
    const live=carrier(doc,{},null,{ac:12+ac,save,resistance})
    assert.equal(live.AC,12+ac)
    assert.equal(mageArmorClass(live),15+ac)
    assert.equal(live.srd.itemSave ?? 0,save)
    for (const n of Object.values(live.saveBonuses)) assert.equal(n,2+save)
    if (resistance) {
        assert.deepEqual(live.srd.itemResistances,[resistance])
        trial(live).hit(11,resistance,"save")
        assert.equal(live.currentHP,95)
    }
    for (const patch of [null,{equipped:false},{attuned:false},{identified:false}]) {
        const c=carrier(doc,patch ?? {})
        assert.equal(c.AC,12+(patch?0:ac))
        assert.equal(mageArmorClass(c),15+(patch?0:ac))
        for(const n of Object.values(c.saveBonuses)) assert.equal(n,2+(patch?0:save))
        if (save) checkSave(c,save,!patch)
        if (resistance) {
            trial(c).hit(11,resistance,"save")
            assert.equal(c.currentHP,patch ? 89 : 95)
        } else if (ac && !patch) attackDefense(c,12+ac)
        assert.equal(c.resourcesUsed,0)
    }
    return "defense"
}

function checkSave(actor,amount,equipped) {
    const ctx=trial(actor)
    ctx.roller.d20=()=>10
    assert.equal(!!save({...ctx,actor:ctx.target,action:{type:"save",tags:[]}},actor,"dex",12+amount),equipped)
}

export function exerciseItems(items) {
    const checks=[]
    for (const doc of items) {
        const run=scenario(doc)
        if (!run) continue
        const key=doc.system.identifier,uuid="Compendium.dnd5e.items.Item."+doc._id
        const row={uuid,key,scenario:run.name,issues:[],observed:[]}
        checks.push(row)
        const original=structuredClone(doc)
        try {
            if (run===chargedStaff && key==="staff-of-power") row.observed.push(passive(doc))
            row.observed.push(run(doc,items,carrier))
            row.sourceIntact=isDeepStrictEqual(original,doc)
            assert.ok(row.sourceIntact,"Изменился источник")
            row.triggered=row.costVerified=row.restrictionsVerified=true
        } catch(error) { record(row,error) }
    }
    return checks
}

function baseDamage(doc) {
    return doc.system.type.baseItem==="blowgun" ? 1 : doc.system.damage.base.number*3
}
function chargedBlade(doc) {
    const pool="uses:"+doc._id
    for (const [d20,con,hp,charges,attuned,dead] of [[1,14,99,1,true,false],[20,14,99,1,true,true],
        [20,15,99,1,true,false],[20,14,100,1,true,false],[20,14,99,1,false,false],[20,14,99,0,true,false]]) {
        const actor=carrier(doc,{attuned,uses:{...doc.system.uses,spent:9-charges}})
        const action=actionFor(actor,doc,"attack")
        const {target,cast,roller}=trial(actor)
        target.currentHP=hp
        assert.ok(action && !actionFor(actor,doc,"save"))
        assert.equal(actor.pools[pool],charges)
        roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        roller.d20=()=>con
        roller.die=()=>3
        assert.ok(cast(action))
        assert.equal(target.dead,dead)
        if (!dead) assert.equal(hp-target.currentHP,d20===1?0:baseDamage(doc)*2+(attuned?4:2))
        assert.equal(actor.pools[pool],charges-Number(dead))
        assert.equal(actor.resourcesUsed,Number(dead))
        assert.equal(actor.kills,Number(dead))
    }
    return "effect"
}
function naturalBlade(doc) {
    const theft=doc.system.identifier.endsWith("-life-stealing")
    for (const [attuned,d20,kind] of [[true,20,"humanoid"],[true,19,"humanoid"],[false,20,"humanoid"],[true,20,"undead"]]) {
        const actor=carrier(doc,{attuned})
        const actions=actor.actions.filter(a=>a.sourceId===doc._id && a.executable && !a.disabled)
        assert.deepEqual(actions.map(a=>a.type),["attack"])
        const {target,cast,roller}=trial(actor)
        target.creatureType=kind
        roller.d20Result=()=>({value:d20,rolls:[d20],mode:"normal"})
        roller.die=()=>3
        const bonus=attuned && d20===20 ? theft ? kind==="undead" ? 0 : 9 : 12 : 0
        assert.ok(cast(actions[0]))
        assert.equal(target.maxHP-target.currentHP,baseDamage(doc)*(d20===20?2:1)+2+bonus)
        assert.equal(actor.tempHP,theft?bonus:0)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(actor.actionSlotsRemaining,0)
    }
    return "damage"
}
function criticalHit(doc) {
    const actor=carrier(doc)
    const action=actionFor(actor,doc,"attack")
    const {target,cast,roller}=trial(actor)
    assert.equal(action.srd?.natural20,"2d6")
    assert.equal(actionFor(carrier(doc,{equipped:false}),doc,"attack"),undefined)
    roller.d20Result=()=>({value:20,rolls:[20],mode:"normal"})
    roller.die=()=>3
    assert.ok(cast(action))
    const regular=baseDamage(doc)
    const critical=doc.system.type.baseItem==="blowgun" ? regular : regular*2
    assert.equal(target.maxHP-target.currentHP,critical+2+6)
    assert.equal(actor.resourcesUsed,doc.system.ammunition?.type || doc.system.type?.baseItem==="dart"?1:0)
    return "damage"
}
function specialArmor(doc) {
    for(const equipped of [true,false]) {
        const actor=carrier(doc,{equipped})
        const {sim,state,target,roller,roundStats}=trial(actor)
        const adamantine=doc.system.identifier.startsWith("adamantine-")
        const check=checkMode({state},actor,"dex",{skill:"ste"})
        const quiet=["breastplate","chainshirt"].includes(doc.system.type.baseItem)
        assert.equal(!!check.disadvantage,equipped && adamantine && !quiet)
        const attack=new CombatActionModel({name:"Проверка",type:"attack",damageFormula:"1d6",damageType:"piercing",tags:["melee","weaponAttack"]})
        roller.d20Result=()=>({value:20,rolls:[20],mode:"normal"})
        roller.die=()=>3
        sim.resolveAttackDamage(state,target,actor,attack,roller,roundStats,attack.attacks[0])
        assert.equal(actor.maxHP-actor.currentHP,equipped && adamantine?3:6)
        assert.equal(actor.resourcesUsed,0)
    }
    return "defense"
}
function ammunition(doc,items) {
    const key={arrow:"shortbow",crossbowBolt:"light-crossbow",slingBullet:"sling"}[doc.system.type.subtype]
    const weapon=items.find(i=>i.system.identifier===key)
    assert.ok(weapon)
    const ammo=structuredClone(doc)
    ammo.id=ammo._id
    Object.assign(ammo.system,{quantity:1,identified:true})
    const actor=carrier(weapon,{},ammo)
    const action=actionFor(actor,weapon,"attack")
    const n=Number(bonus.exec(doc.system.identifier)[1])
    const {target,cast,roller,sim,state}=trial(actor)
    target.AC=15+n
    roller.d20Result=()=>({value:10,rolls:[10],mode:"normal"})
    roller.die=()=>3
    assert.ok(cast(action))
    assert.equal(target.maxHP-target.currentHP,baseDamage(weapon)+2+n)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.pools["quantity:"+ammo.id],0)
    actor.actionSlotsRemaining=1
    assert.ok(!sim.isActionAvailable(action,state.options,actor))
    return "damage"
}

function enchantedWeapon(doc) {
    const [family,bonus,kind,rider]=tiered.find(([key])=>doc.system.identifier.startsWith(key))
    const hammer=family==="dwarven-thrower",speed=family==="scimitar-of-speed"
    const owner=hammer?"dwarf":family==="holy-avenger-"?"paladin":"fighter"
    const blade=(c,mode="melee")=>c.actions.find(a=>a.sourceId===doc._id &&
        a.type==="attack" && a.tags.includes(mode) && a.actionSlot==="action" && !a.disabled)
    assert.equal(blade(carrier(doc,{equipped:false},null,null,owner)),undefined)
    const run=(patch,empowered)=>{
        const actor=carrier(doc,patch,null,null,owner)
        const {state,target,cast,roller}=trial(actor)
        const action=blade(actor,empowered && hammer?"ranged":"melee")
        assert.equal(action.attackBonus,5+(empowered?bonus:0))
        assert.ok(!actor.actions.some(a=>a.sourceId===doc._id && ["damage","save"].includes(a.type)))
        target.srd={...target.srd,kind}
        roller.die=()=>3
        roller.d20=()=>10
        roller.d20Result=()=>({value:12,rolls:[12],mode:"normal"})
        const bonusAction=actor.actions.find(a=>a.sourceId===doc._id && a.actionSlot==="bonus")
        if (empowered && (family==="flame-tongue-" || speed)) {
            assert.ok(bonusAction && cast(bonusAction))
            assert.ok(actor.bonusSpent)
            assert.equal(actor.actionSlotsRemaining,1)
        } else if (!empowered) assert.equal(bonusAction,undefined)
        if (hammer && empowered) target.position.x=5
        if (!speed || !empowered) assert.ok(cast(action))
        assert.equal(target.maxHP-target.currentHP,baseDamage(doc)+2+(empowered?bonus+rider:0))
        if (family==="giant-slayer-") assert.equal(target.conditions.some(c=>c.id==="prone"),empowered)
        assert.equal(actor.resourcesUsed,0)
        assert.equal(state.combatants.length,2)
    }
    run({},true)
    if (doc.system.attunement==="required") run({attuned:false},false)
    else {
        const actor=carrier(doc)
        const {target,cast,roller}=trial(actor)
        roller.d20Result=()=>({value:12,rolls:[12],mode:"normal"})
        roller.die=()=>3
        assert.ok(cast(blade(actor)))
        assert.equal(target.maxHP-target.currentHP,baseDamage(doc)+2+bonus)
    }
    return "damage"
}

function boostPotion(doc) {
    const actor=carrier(doc,{equipped:false})
    const a=actionFor(actor,doc,"srd")
    assert.equal(a?.actionSlot,"action")
    assert.ok(a.tags.includes("magicItem") && a.tags.includes("potion"))
    assert.equal(actionFor(carrier(doc,{identified:false}),doc,"srd"),undefined)
    assert.equal(actionFor(carrier(doc,{quantity:0}),doc,"srd"),undefined)
    const {start,cast,sim,state,target,roller,hit}=trial(actor)
    start()
    actor.concentration={id:"existing"}
    assert.ok(!aquaticRespiration(actor))
    const before=structuredClone(actor.spellSlots)
    assert.ok(cast(a))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.pools["quantity:"+doc._id],0)
    assert.equal(actor.concentration.id,"existing")
    assert.deepEqual(actor.spellSlots,before)
    assert.ok(!sim.isActionAvailable(a,state.options,actor))
    const key=doc.system.identifier.slice("potion-of-".length)
    const e=actor.srdEffects.find(e=>e.action===a)
    if (key==="growth" || key==="diminution") {
        assert.equal(e.key,"enlarge-reduce")
        assert.equal(e.remaining,600)
        assert.equal(e.reduced,key==="diminution")
        assert.equal(actor.srd.sizeRank,key==="growth"?3:1)
        assert.equal(actor.size.width,key==="growth"?2:1)
        return "effect"
    }
    assert.equal(e.remaining,key==="speed"?10:600)
    switch(key) {
        case "speed":
            assert.ok(actor.activeEffects.some(a=>a.kind==="haste" && a.hastedWeaponAttack && a.dexSaveAdvantage))
            assert.equal(getArmorClass(actor),14)
            break
        case "heroism":
            assert.equal(actor.tempHP,10)
            roller.die=()=>3
            assert.equal(sim.rollActiveAttackBonus(state,actor,roller).total,3)
            assert.equal(sim.rollActiveSaveBonus(state,actor,"con",roller).total,3)
            break
        case "water-breathing": assert.ok(aquaticRespiration(actor)); break
        case "invisibility": assert.ok(!state.world.canSee(target,actor)); break
        case "flying": assert.equal(actor.movement.fly,30); return "movement"
        default:
            hit(11,key.split("-")[0],"save")
            assert.equal(actor.currentHP,95)
    }
    return "defense"
}

function travel(doc) {
    const {identifier:key}=doc.system
    const swim=key==="gloves-of-swimming-and-climbing",boots=key==="boots-of-striding-and-springing"
    const scene=captureScene({id:"terrain",width:1200,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},regions:[{id:"strip",
            shapes:[{type:"rectangle",x:swim?0:200,y:0,width:swim?1200:200,height:500}],
            ...(swim ? {flags:{"rebreya-gen":{water:{depth:100,surface:10}}}} : {}),
            behaviors:swim?[]:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}]})
    for (const patch of [null,{equipped:false},{attuned:false},{quantity:0},{identified:false},{magicAvailable:false}]) {
        const actor=carrier(doc,patch??{})
        const {target,state,sim,roller,roundStats}=trial(actor)
        actor.position={x:1,y:2}
        target.position={x:5,y:2}
        target.start=true
        startEncounter(sim,state,scene)
        const path=state.world.path(actor,target,5,state.combatants)
        const expected=!patch ? 15 : swim ? 30 : 25
        assert.equal(path.reduce((n,s)=>n+s.cost,0),expected)
        assert.equal(path.some(s=>s.jump),boots && !patch)
        actor.movementSpent=actor.diagonalSteps=0
        actor.turnActionSpent=true
        actor.actionSlotsRemaining=0
        const hit=new CombatActionModel({id:"test",type:"attack",range:5,tags:["weaponAttack","melee"],damageFormula:"5"})
        sim.prepareMovementForAction(state,actor,hit,roller,roundStats)
        assert.equal(actor.position.x,4)
        assert.equal(actor.movementSpent,expected)
        assert.ok(!actor.actionUses.Dash)
    }
    return "movement"
}

function protection(doc) {
    const key=doc.system.identifier
    const cases=[null,{equipped:false},{quantity:0},{identified:false},{magicAvailable:false}]
    if (doc.system.attunement==="required") cases.push({attuned:false})
    for (const patch of cases) {
        const actor=carrier(doc,key==="periapt-of-health" ? {attuned:false,...patch} : patch??{})
        const c=trial(actor)
        const expected=!patch
        switch(key) {
            case "brooch-of-shielding":
                c.hit(11,"force","save")
                assert.equal(actor.currentHP,expected?95:89)
                break
            case "periapt-of-health": {
                assert.ok(!actor.conditionImmunities.includes("poisoned"))
                const spell=(key,spellLevel)=>new CombatActionModel({id:key,type:"srd",name:key,range:60,tags:["spell"],
                    srd:{key,castMod:5},spellLevel,saveDC:20,damageFormula:"14d6",damageType:"necrotic"})
                const ctx={...c,actor:c.target,target:actor}
                assert.equal(srdTargets({...ctx,action:spell("contagion",5)}).includes(actor),!expected)
                assert.ok(resolveSrdAction({...ctx,action:spell("harm",6),prepaid:{slot:6}}))
                assert.ok(actor.currentHP<100)
                assert.equal(actor.maxHP,expected ? 100 : actor.currentHP)
                break
            }
            case "periapt-of-proof-against-poison":
                c.hit(11,"poison","save")
                assert.equal(actor.currentHP,expected?100:89)
                assert.equal(actor.conditionImmunities.includes("poisoned"),expected)
                break
            case "periapt-of-wound-closure":
                Object.assign(actor,{currentHP:0,lifeState:"unstable",deathFailures:2})
                c.event(c,"start")
                assert.equal(actor.lifeState,expected?"stable":"unstable")
                assert.equal(actor.deathFailures,expected?0:2)
                break
            case "spellguard-shield":
            case "mantle-of-spell-resistance":{
                const mode={}
                c.event(c,"saveMode",{mode,action:{type:"save",tags:["spell"]},ability:"dex",caster:c.target})
                assert.equal(!!mode.advantage,expected)
                break
            }
            case "cloak-of-displacement":{
                const chance=()=>c.sim.estimatedAttackChance(c.state,c.target,actor,{attackBonus:2,tags:["melee"]},false,false)
                assert.ok(Math.abs(chance()-(expected ? .55*.55 : .55))<1e-6)
                c.hit(1)
                assert.equal(chance(),.55)
                break
            }
            case "goggles-of-night": assert.equal(actor.senses.darkvision,expected?60:0); break
            case "ring-of-swimming": assert.equal(actor.movement.swim ?? 0,expected?40:0); break
            case "necklace-of-adaptation": assert.equal(aquaticRespiration(actor),expected); break
            case "ring-of-feather-falling":
                actor.position.elevation=30
                settleFalls(c,[{victim:actor,floor:0}])
                assert.equal(actor.currentHP===100,expected)
                assert.equal(actor.position.elevation,0)
                break
            default: assert.fail("Нет проверки "+key)
        }
        assert.equal(actor.resourcesUsed,0)
        assert.ok(actor.reactionAvailable)
    }
    if (key==="goggles-of-night") return "detection"
    if (key==="ring-of-swimming" || key==="ring-of-feather-falling") return "movement"
    return "defense"
}

function giantStrength(doc,items) {
    const potion=doc.type==="consumable"
    const key=doc.system.identifier
    const score=key==="gauntlets-of-ogre-power" ? 19 : giantScores[giantType.exec(key)[1]]
    const sword=structuredClone(items.find(i=>i.system.identifier==="longsword"))
    sword.id=sword._id
    sword._stats={compendiumSource:"Compendium.dnd5e.items.Item."+sword.id}
    Object.assign(sword.system,{equipped:true,identified:true,proficient:1,quantity:1})
    for (const patch of [null,{quantity:0},{identified:false},...(potion?[]:[{equipped:false},{attuned:false}])]) {
        const c=carrier(doc,patch??{},sword)
        if (potion) {
            const dose=actionFor(c,doc,"srd")
            assert.equal(!!dose,!patch)
            if (!patch) {
                assert.equal(c.strength,14)
                const ctx=trial(c)
                assert.equal(dose.actionSlot,"action")
                assert.ok(ctx.cast(dose))
                assert.equal(c.actionSlotsRemaining,0)
                assert.equal(c.pools["quantity:"+doc._id],0)
                assert.equal(c.srdEffects.find(e=>e.action===dose).remaining,600)
            }
        }
        const expected=patch ? 14 : score
        const mod=Math.floor((expected-10)/2)
        assert.equal(c.resourcesUsed,potion && !patch ? 1 : 0)
        assert.equal(c.strength,expected)
        assert.equal(c.abilityMods.str,mod)
        assert.equal(c.saveBonuses.str,mod)
        assert.equal(c.srd.grappleBonus,mod)
        const attack=actionFor(c,sword,"attack")
        assert.equal(attack.attackBonus,3+mod)
        assert.equal(attack.averageDamage,4.5+mod)
    }
    return "ability"
}

function summonDevice(doc) {
    const key=doc.system.identifier
    const staff=key==="staff-of-the-python"
    const action=c=>c.actions.find(a=>a.srd?.key===key)
    const build=patch=>carrier(doc,patch,null,null,"druid")
    assert.ok(!action(build({attuned:false})))
    assert.ok(!action(build({equipped:false})))
    if (staff) assert.ok(!action(carrier(doc)))
    const actor=build({}), use=action(actor)
    assert.ok(use && !use.consumesSpellSlot && use.actionSlot==="action")
    const ctx=trial(actor)
    ctx.start()
    actor.srdSilenced=true
    assert.ok(!ctx.cast(use))
    actor.srdSilenced=false
    assert.ok(ctx.cast(use))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(ctx.state.summonedCreatures.length,1)
    const [npc]=ctx.state.summonedCreatures
    assert.equal(npc.summonProfile,staff?"giant-constrictor-snake":"djinni")
    assert.ok(npc.srdCommand.ordered && npc.srdCommand.actor===actor)
    assert.ok(ctx.state.world.canPlace(npc,npc.position,ctx.state.combatants))
    ctx.target.AC=10 // Unarmoured, within reach on the first turn.
    ctx.state.round++
    ctx.sim.runTurn(ctx.state,npc,ctx.roller,ctx.roundStats)
    assert.ok(npc.damageDealt>0 && ctx.target.currentHP<ctx.target.maxHP)
    if (staff) {
        assert.ok(!actor.concentration && actor.actions.some(a=>a.srd?.recall))
        assert.ok(!actor.actions.includes(use))
        assert.ok(ctx.cast(actor.actions.find(a=>a.srd?.recall)))
        assert.ok(actor.bonusSpent && npc.excluded)
        assert.equal(ctx.state.srdObjects[0].sourceId,use.sourceId)
    } else {
        assert.equal(actor.pools[use.costs[0].key],0)
        assert.equal(actor.concentration.id,npc.srdCommand.concentrationId)
        assert.ok(ctx.sim.endConcentration(ctx.state,actor))
        assert.ok(npc.excluded)
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        assert.ok(!ctx.cast(use))
    }
    return "summon"
}

// This oracle is independent of the runtime source map. The actual actor
// and activity, not a manually constructed spell, must pass the trial.
function tableDevice(doc) {
    const key=doc.system.identifier
    const bag={"bag-of-tricks-grey":"dire-wolf","bag-of-tricks-rust":"lion","bag-of-tricks-tan":"giant-hyena"}[key]
    const horn={"silver-horn-of-valhalla":2,"brass-horn-of-valhalla":3,"bronze-horn-of-valhalla":4,"iron-horn-of-valhalla":5}[key]
    const gem=key.startsWith("elemental-gem-")
    const element=/-(earth|air|fire|water)(?:-elementals)?$/.exec(key)?.[1]
    const carrierWith=patch=>carrier(doc,{equipped:false,attuned:false,...patch},null,null,"fighter",
        {weaponProf:{value:["sim","mar"]},armorProf:{value:["med"]}})
    const action=t=>t.actions.find(a=>a.sourceId===doc._id && a.srd?.key===key && a.executable)
    assert.ok(!action(carrierWith({quantity:0})))
    assert.ok(!action(carrierWith({magicAvailable:false})))
    const actor=carrierWith({}), use=action(actor)
    assert.ok(use && !use.consumesSpellSlot && use.actionSlot==="action")
    assert.equal(use.costs[0].remaining,bag?3:1)
    assert.equal(use.costs[0].cost,1)
    const ctx=trial(actor)
    ctx.target.AC=4
    ctx.start()
    let rolls=0
    ctx.state.summonRng=()=>{++rolls;return bag ? .82 : 0}
    if (element && !gem && element!=="earth") {
        assert.ok(!ctx.cast(use))
        use.srd.readyForSummoning=true
    }
    if (horn || element && !gem) {
        actor.srdSilenced=true
        assert.ok(!ctx.cast(use))
        actor.srdSilenced=false
    }
    assert.equal(rolls,0)
    assert.ok(ctx.cast(use))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.pools["uses:"+doc._id],bag?2:0)
    assert.equal(actor.srdSummonCosts["uses:"+doc._id],1)
    assert.equal(rolls,horn || (bag?1:0))
    const members=ctx.state.summonedCreatures
    assert.equal(members.length,horn ? 2*horn : 1)
    for(const npc of members) {
        assert.equal(npc.summonProfile,horn?"berserker":bag || element+"-elemental")
        assert.ok(npc.srdCommand.ordered && npc.srdCommand.actor===actor)
        assert.ok(ctx.state.world.canPlace(npc,npc.position,ctx.state.combatants))
    }
    const npc=members[0]
    if (bag) {
        assert.ok(actor.bonusSpent && !actor.concentration)
        // Finish the current turn, without resetting its action budget.
        ctx.sim.runTurn(ctx.state,npc,ctx.roller,ctx.roundStats)
        assert.equal(npc.turns,0)
        companionTurns(ctx.sim,ctx.state,actor,ctx.roller,ctx.roundStats)
    } else {
        ++ctx.state.round
        ctx.sim.runTurn(ctx.state,npc,ctx.roller,ctx.roundStats)
    }
    assert.ok(npc.damageDealt>0 && ctx.target.currentHP<ctx.target.maxHP)
    if (element) {
        assert.equal(actor.concentration.id,npc.srdCommand.concentrationId)
        ctx.sim.endConcentration(ctx.state,actor)
        assert.ok(npc.srdUncontrolled && npc.team==="enemy" && !npc.dead)
    } else assert.ok(!actor.concentration)
    ctx.sim.applyDamage(ctx.state,ctx.target,npc,{name:"expiration",tags:[]},npc.currentHP+50,ctx.roundStats,
        {roller:ctx.roller,mitigated:true})
    assert.ok(npc.dead && npc.excluded)
    return "summon"
}

// The installed item text, not the runtime device registry, supplies the
// expected monster UUID. The item + scenario fingerprint is checked apart.
function figurineDevice(doc) {
    const key=doc.system.identifier, count=key.endsWith("golden-lions")?2:1
    const max=key.endsWith("goat-of-traveling")?24:count
    const [activity]=Object.values(doc.system.activities)
    const uuid=doc.system.description.value.match(/Compendium\.dnd5e\.monsters\.Actor\.\w+/)?.[0]
    const expected=profileFor(uuid)
    assert.ok(expected && expected.uuid===uuid,"Нет исходного монстра статуэтки")
    const select=t=>t.actions.find(a=>a.sourceId===doc._id && a.srd?.key===key && !a.srd.recall &&
        a.executable && (a.srd.figurines??1)===count)
    assert.ok(!select(carrier(doc,{quantity:0})))
    assert.ok(!select(carrier(doc,{magicAvailable:false})))
    const actor=carrier(doc,{equipped:false,attuned:false})
    const action=select(actor)
    assert.ok(action && action.actionSlot==="action" && !action.consumesSpellSlot)
    assert.equal(action.range,60)
    assert.equal(action.costs[0].remaining,max)
    assert.equal(action.costs[0].cost,count)
    const ctx=trial(actor)
    ctx.start()
    ctx.state.summonRng=()=>assert.fail("Случайный выбор для фиксированного вида")
    actor.srdSilenced=true
    assert.ok(!ctx.cast(action))
    actor.srdSilenced=false
    assert.ok(ctx.cast(action))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.concentration && !actor.bonusSpent)
    assert.equal(actor.pools["uses:"+doc._id],max-count)
    assert.equal(actor.srdSummonCosts["uses:"+doc._id],count)
    const members=ctx.state.summonedCreatures
    assert.equal(members.length,count)
    for (const npc of members) {
        assert.equal(npc.summonProfile,expected.key)
        assert.equal(npc.currentHP,expected.hp)
        assert.equal(npc.srdCommand.remaining,Number(activity.duration.value)*600)
        assert.equal(npc.srdCommand.ordered,expected.key!=="nightmare")
        assert.ok(ctx.sim.distance(ctx.state,actor,npc)<=60)
        assert.ok(ctx.state.world.canPlace(npc,npc.position,ctx.state.combatants))
        if (key.endsWith("goat-of-terror") || key.endsWith("ebony-fly")) assert.ok(!npc.actions.length)
        else assert.ok(npc.actions.some(a=>a.type==="attack" && a.executable))
        if (key.endsWith("onyx-dog")) assert.equal(npc.senses.seeInvisibility,60)
        if (expected.key==="nightmare") {
            ctx.target.AC=1
            assert.ok(ctx.sim.distance(ctx.state,npc,ctx.target)<=5)
            ++ctx.state.round
            ctx.sim.runTurn(ctx.state,npc,ctx.roller,ctx.roundStats)
            assert.ok(npc.damageDealt>0 && ctx.target.currentHP<ctx.target.maxHP && !npc.srdCommand.ordered)
        }
        ctx.sim.applyDamage(ctx.state,ctx.target,npc,{name:"expiration",tags:[]},npc.currentHP+50,
            ctx.roundStats,{roller:ctx.roller,mitigated:true})
        assert.ok(npc.dead && npc.excluded && !npc.srdCommand)
        const landed=ctx.state.srdObjects.at(-1)
        assert.ok(landed.magical && landed.ownerId===actor.id)
        assert.deepEqual(landed.position,npc.position)
    }
    assert.equal(ctx.state.srdObjects.length,count)
    assert.equal(actor.pools["uses:"+doc._id],max-count)
    return "summon"
}
