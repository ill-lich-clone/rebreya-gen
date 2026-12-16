import test from "node:test"
import assert from "node:assert/strict"
import {arena} from "./antimagic-fixture.mjs"
import {readPacks,packDirectory} from "../heroes/srd-fixture.mjs"
import {existsSync} from "node:fs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {has} from "../../scripts/srd/core.mjs"

function target(effects,attributes={},items=[]) {
    return {id:"target",name:"Target",type:"character",items,effects,system:{
        attributes:{hp:{value:40,max:40},ac:{calc:"default"},...attributes},
        abilities:{dex:{mod:2}}}}
}

test("внешняя магия сохраняет уровень из сообщения dnd5e, не превращая соседние эффекты в заклинания",()=>{
    const marked={_id:"a",flags:{dnd5e:{spellLevel:1}},statuses:["frightened"]}
    const mundane={_id:"b",statuses:["prone"]}
    const c=arena({hero:imported(target([marked,mundane])),x:3})
    const read=()=>["frightened","prone"].map(id=>has(c.hero,id))
    assert.deepEqual(read(),[true,true])
    const f=c.field()
    assert.deepEqual(read(),[false,true])
    c.remove(f)
    assert.deepEqual(read(),[true,true])
})

test("для заклинания с чужого Actor dnd5e 6 ссылка на действие важнее ссылки на концентрацию", {skip:!existsSync(packDirectory)},async()=>{
    const {spells,items}=await readPacks(["spells","items"])
    const ring=items.find(i=>i.system.identifier==="ring-of-protection")
    ring._stats={compendiumSource:"Compendium.dnd5e.items.Item."+ring._id}
    ring.system.equipped=ring.system.attuned=ring.system.identified=true
    const caster={id:"caster",items:new Map()}
    const effect=id=>{
        const spell=spells.find(i=>i.system.identifier===id)
        caster.items.set(spell._id,spell)
        const e=spell.effects[0]
        return {...e,origin:"Actor.caster.ActiveEffect.concentration",getSourceActor:()=>caster,
            system:{...e.system,origin:{activity:"Actor.caster.Item."+spell._id+".Activity.slot",effect:"Actor.caster.ActiveEffect.concentration"}}}
    }
    const cards=[effect("bless"),effect("shield-of-faith")]
    // Copies are enabled on application, while the template stays disabled.
    assert.deepEqual(imported(target(cards)).activeEffects,[])
    const active=cards.map(e=>({...e,disabled:false}))
    const c=arena({hero:imported(target(active,{},[ring])).cloneForRun(),x:3})
    const read=()=>[getArmorClass(c.hero),c.sim.rollActiveAttackBonus(c.state,c.hero,c.roller).total]
    assert.deepEqual(read(),[15,3])
    const f=c.field()
    assert.deepEqual(read(),[12,0])
    c.remove(f)
    assert.deepEqual(read(),[15,3])
})

test("действующее Ускорение из SRD переносится на исходный и подготовленный лист с одной прибавкой к скорости и КД",{skip:!existsSync(packDirectory)},async()=>{
    const {spells}=await readPacks(["spells"])
    const haste=spells.find(i=>i.system.identifier==="haste")
    const e=haste.effects[0]
    for(const prepared of [false,true]){
        const card={...e,_stats:{compendiumSource:"Compendium.dnd5e.spells.Item."+haste._id+".ActiveEffect."+e._id}}
        const doc=target([card],{ac:{calc:"default",value:prepared?14:null},movement:{speeds:{walk:prepared?60:30}}})
        if(prepared)doc._source={system:{attributes:{movement:{speeds:{walk:30}}}}}
        const c=arena({hero:imported(doc).cloneForRun(),x:3})
        const t=c.hero
        const read=()=>[getArmorClass(t),c.sim.availableMovement(t),!!c.sim.saveRollMode(t,"dex",c.state).advantage]
        assert.deepEqual(read(),[14,60,true])
        const f=c.field()
        assert.deepEqual(read(),[12,30,false])
        c.remove(f)
        assert.deepEqual(read(),[14,60,true])
    }
})
