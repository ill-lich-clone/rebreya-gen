import test from "node:test"
import assert from "node:assert/strict"
import {arena} from "./antimagic-fixture.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {getSaveBonus} from "../../scripts/combat/actor-stats.mjs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {has} from "../../scripts/srd/core.mjs"

const ac="system.attributes.ac.bonus",saving="system.bonuses.abilities.save",dr="system.traits.dr.value"
const bonus=(key,value)=>({key,type:"add",value})
function warded({effects,prepared=false,items=[]}) {
    const data={id:"hero",name:"H",type:"character",items,effects,
        _source:{system:{traits:{dr:{value:["cold"]}}}},
        system:{details:{level:5},attributes:{hp:{max:40,value:40},ac:{calc:"default",value:prepared?14:null}},
            traits:{dr:{value:prepared?["cold","fire"]:["cold"]}},
            abilities:{dex:{mod:2,...(prepared?{save:{value:3}}:{})},con:{mod:2}}}}
    const initial=structuredClone(data)
    const c=arena({hero:imported(data).cloneForRun(),x:3})
    c.checkSource=()=>assert.deepEqual(data,initial)
    return c
}

test("магия действующего ActiveEffect с уже рассчитанной КД и спасброском применяется один раз и истекает в поле",()=>{
    const gift={_id:"gift",statuses:["blinded"],duration:{rounds:4,remaining:2},system:{magical:true,
        changes:[bonus(ac,2),bonus(saving,"+1"),bonus(dr,"fire"),bonus(dr,"cold")]}}
    for(const prepared of [false,true]){
        const c=warded({effects:[gift,{...gift,disabled:true},{...gift,isSuppressed:true}],prepared})
        const t=c.hero
        const read=()=>[getArmorClass(t),getSaveBonus(t,"dex")+c.sim.rollActiveSaveBonus(c.state,t,"dex",c.roller).total,
            has(t,"blinded"),resistsDamage(t,"fire"),resistsDamage(t,"cold")]
        const on=[14,3,true,true,true],off=[12,2,false,false,true]
        assert.deepEqual(read(),on)
        const field=c.field()
        assert.deepEqual(read(),off)
        c.sim.expireActiveEffects(t,c.state,c.roller)
        c.move(t,5)
        assert.deepEqual(read(),on)
        c.move(t,3)
        c.sim.expireActiveEffects(t,c.state,c.roller)
        c.remove(field)
        assert.deepEqual(read(),off)
        c.checkSource()
    }
})

test("Благословение с листа даёт одну к4 к атаке и спасброску, статусы без магии не подавляются",()=>{
    const changes=[bonus(saving,"1d4"),...["mwak","msak","rwak","rsak"].map(k=>bonus("system.bonuses."+k+".attack","1d4"))]
    const c=warded({effects:[{_id:"bless",duration:{seconds:60,remaining:12},system:{magical:true,changes}},
        {_id:"venom",system:{magical:false},statuses:["poisoned"]}]})
    const t=c.hero
    const read=()=>[c.sim.rollActiveAttackBonus(c.state,t,c.roller).total,c.sim.rollActiveSaveBonus(c.state,t,"dex",c.roller).total,has(t,"poisoned")]
    assert.deepEqual(read(),[3,3,true])
    const field=c.field()
    assert.deepEqual(read(),[0,0,true])
    c.sim.expireActiveEffects(t,c.state,c.roller)
    c.remove(field)
    assert.deepEqual(read(),[3,3,true])
    c.sim.expireActiveEffects(t,c.state,c.roller)
    assert.deepEqual(read(),[0,0,true])
    c.checkSource()
})

test("ссылка на заклинание своего листа распознаёт магию, совпадение ID у другого Actor недостаточно",()=>{
    const spell={id:"s",type:"spell",name:"Spell",system:{level:1}}
    const local={_id:"linked",origin:"Actor.hero.Item.s",statuses:["frightened"],system:{changes:[bonus(ac,2)]}}
    const other={...local,_id:"ordinary",origin:"Actor.npc.Item.s",statuses:["poisoned"]}
    const c=warded({items:[spell],effects:[local,other]})
    assert.equal(getArmorClass(c.hero),14)
    c.field()
    assert.equal(getArmorClass(c.hero),12)
    assert.ok(!has(c.hero,"frightened") && has(c.hero,"poisoned"))
    c.checkSource()
})

test("просроченные и неоднозначные изменения листа не превращаются в выдуманные бонусы",()=>{
    const c=warded({effects:[
        {_id:"old",duration:{rounds:1,remaining:0},system:{magical:true,changes:[bonus(ac,3)]}},
        {_id:"conditional",system:{magical:true,changes:[bonus("system.bonuses.mwak.attack","1d4"),bonus(ac,"@abilities.dex.mod")]}},
        {_id:"foreign",system:{changes:[bonus(ac,1)]}}
    ]})
    assert.equal(getArmorClass(c.hero),12)
    assert.equal(c.sim.rollActiveAttackBonus(c.state,c.hero,c.roller).total,0)
    c.checkSource()
})
