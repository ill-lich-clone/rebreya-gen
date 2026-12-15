import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat} from "./equipment.mjs"
import {gear} from "./rebreya-gear.mjs"
import {fighter} from "../srd/duel.mjs"
import {coverBetween} from "../../scripts/scene/interposition.mjs"

function prepare(c){
    c.target.position={x:4,y:1}
    c.roller.die=s=>s===20?15:3
    c.foe=(x,y=1,team="enemy")=>{
        const t=fighter("t-"+c.state.combatants.length,team)
        t.position={x,y}
        c.state.combatants.push(t)
        return t
    }
    c.start(c.actor)
    return c
}

function shot(props,values,feats=[],loaded=6,extra={}){
    const g=gear(["lchFirearmAmmunition",...props],{reload:"Смена магазина 6",...values},"1d6",extra)
    g.flags["rebreya-main"].firearmAmmoState={current:loaded}
    return prepare(equipped([g,...feats.map(i=>feat(i))]))
}

test("Разброс сравнивает общий бросок с КД каждого соседа, включая союзника, и не даёт второй урон основной цели",()=>{
    for(const expert of [true,false]){
        const c=shot(["lchFirearmScatter"],{scatterDamage:"1d6"},expert?[1929]:[])
        const a=c.foe(4,2),b=c.foe(5,2),ally=c.foe(5,1,"party"),far=c.foe(6)
        b.AC=35
        const hp=a.currentHP
        c.attack(c.get("ptest"))
        assert.equal(hp-a.currentHP,expert?5:3)
        assert.equal(hp-ally.currentHP,expert?5:3)
        assert.equal(hp-c.target.currentHP,5)
        assert.equal(hp-b.currentHP,0)
        assert.equal(hp-far.currentHP,0)
    }
})

test("Эксперт в дробовиках направляет дополнительный урон в единственную поражённую цель",()=>{
    const c=shot(["lchFirearmScatter"],{scatterDamage:"1d6"},[1929])
    c.foe(4,2).AC=50
    const hp=c.target.currentHP
    c.attack(c.get("ptest"))
    assert.equal(hp-c.target.currentHP,10)
})

test("Мастер громоздкого оружия тратит дополнительные атаки на кости первой, стабилизация одна",()=>{
    const doc=gear(["lchFirearmAmmunition","lchFirearmBulky","two"],{reload:"Смена магазина 6"})
    doc.flags["rebreya-main"].firearmAmmoState={current:6}
    const c=prepare(equipped([doc,feat(1458),{type:"feat",name:"Extra Attack",id:"extra",system:{identifier:"extra-attack"}}]))
    assert.equal(c.get("ptest").attacks.length,2)
    const hp=c.target.currentHP
    c.resolve(c.get("ptest"))
    assert.equal(hp-c.target.currentHP,8)
    assert.equal(c.actor.pools["magazine:ptest"],5)
    assert.ok(c.actor.bonusSpent)
})

test("Надменный стрелок получает только один дополнительный выстрел той же карточки и повышает шанс осечки",()=>{
    const c=shot([],{misfire:1},[1718])
    const bonus=c.get("ptest","bonus")
    assert.ok(bonus && !c.ready(bonus))
    c.resolve(c.get("ptest"))
    assert.ok(c.ready(bonus))
    c.resolve(bonus)
    assert.ok(!c.ready(bonus))
    assert.equal(c.actor.pools["magazine:ptest"],4)
    assert.equal(c.actor.srd.magazines[0].misfire,2)
})

function volley(auto,feats,loaded=6){
    const key=auto?"lchAutoFire00001":"lchSemiFire00001"
    const c=shot([auto?"lchFirearmAutomatic":"lchFirearmSemiAutomatic"],{},feats,loaded,{
        volley:{_id:key,type:"save",name:"Залп",activation:{type:"action"},
            target:{template:{type:"cone",size:30,units:"ft"},affects:{type:"creature"}},
            save:{ability:["dex"],dc:{calculation:"dex"}},damage:{onSave:"half",
                parts:[{number:2,denomination:12,types:["piercing"]}]}}})
    c.volley=c.actor.actions.find(a=>a.type==="save")
    c.roller.die=s=>s===20?1:4
    return c
}
test("Залпы оплачиваются по виду атаки. Защитный огонь снижает урон и временно прикрывает союзника",()=>{
    for(const auto of [true,false]){
        const c=volley(auto,[218]),{actor,target,sim,state}=c
        const ally=c.foe(4,2,"party")
        sim.chooseTargets=()=>[target,ally]
        const hp=target.currentHP
        c.resolve(c.volley)
        assert.equal(actor.pools["magazine:ptest"],auto?0:4)
        assert.equal(hp-target.currentHP,auto?4:8)
        assert.equal(hp-ally.currentHP,auto?0:8)
        assert.equal(coverBetween(state,target,ally),auto?2:0)
        c.event({...c,actor:ally},"end")
        assert.equal(coverBetween(state,target,ally),0)
    }
})

function bow(level,qty){
    const w=weapon("longbow","1d8",["amm","two"],{type:{value:"martialR",baseItem:"longbow"},range:{value:60,long:300,units:"ft"},
        actionType:"rwak",ammunition:{type:"arrow"}})
    const q={type:"consumable",id:"quiver",name:"Стрелы",system:{type:{value:"ammo",subtype:"arrow"},quantity:qty}}
    const c=prepare(equipped([w,feat(1103),feat(1707),q],level))
    c.actor.originAim=2
    return c
}

test("Множественный выстрел учитывает уровень, размер колчана, дальность от первой цели и отдельный бросок",()=>{
    for(const [level,qty,n] of [[8,9,2],[9,9,3],[15,9,4],[15,2,2]]){
        const c=bow(level,qty)
        const nearby=[c.target,c.foe(5),c.foe(7),c.foe(8)],other=c.foe(16)
        const hp=c.target.currentHP
        c.sim.chooseTargets=()=>[c.target]
        const totals=[]
        c.roller.die=s=>s===20?18:3
        const old=c.roller.d20Result.bind(c.roller)
        c.roller.d20Result=m=>{totals.push(m);return old(m)}
        c.resolve(c.get("longbow"))
        assert.equal(c.actor.pools["quantity:quiver"],qty-n)
        assert.equal(nearby.filter(t=>t.currentHP<hp).length,n)
        assert.ok(nearby.slice(0,n).every(t=>hp-t.currentHP===9))
        assert.equal(other.currentHP,hp)
        assert.equal(totals.length,n)
        assert.ok(!c.actor.originAim)
    }
})

function flame(feats=[]){
    const doc=gear(["two","lchFirearmAmmunition","lchFirearmOverheat"],{overheat:2,reload:"Долгая смена магазина 3"},"3d6")
    doc.flags["rebreya-main"].firearmAmmoState={current:3}
    doc.system.type.baseItem=doc.flags["rebreya-main"].gearId="ognemyot"
    doc.system.damage.base.types=["fire"]
    doc.system.range={units:"ft"}
    const c=prepare(equipped([doc,...feats.map(n=>feat(n))]))
    c.target.position.x=3
    c.roller.die=s=>s===20?1:s===8?2:5
    c.sim.chooseTargets=()=>[c.target]
    c.sprays=c.actor.actions.filter(a=>a.sourceId===doc.id)
    return c
}
test("Пиротехник и Эксперт в огнемётах опираются на общий остаток, область и действительные кости",()=>{
    for(const expert of [false,true]){
        const c=flame(expert?[1743,1934]:[])
        const {actor:a,target:t,sprays}=c
        assert.deepEqual(sprays.map(x=>[x.type,x.aoeShape,x.range,x.saveDC]),[["save","cone",15,15],["save","line",25,15]])
        const modes=[]
        const raw=c.roller.d20.bind(c.roller)
        c.roller.d20=m=>{modes.push(!!m.disadvantage);return raw(m)}
        const hp=a.currentHP,enemy=t.currentHP
        c.resolve(sprays[0])
        assert.equal(hp-a.currentHP,0)
        assert.equal(enemy-t.currentHP,15)
        a.turnActionSpent=false
        a.actionSlotsRemaining=1
        c.resolve(sprays[1])
        assert.equal(enemy-t.currentHP,35)
        assert.equal(hp-a.currentHP,expert?1:5)
        assert.equal(a.pools["magazine:ptest"],1)
        assert.deepEqual(modes,[expert,expert])
    }
})
test("Простая аура наносит урон при входе либо в начале хода максимум один раз в раунд",()=>{
    const c=flame([1743]),{actor,sim,state,target:t}=c
    c.resolve(c.sprays[0])
    actor.turnActionSpent=false
    actor.actionSlotsRemaining=1
    c.resolve(c.sprays[0])
    const hp=t.currentHP
    t.position.x=2
    c.event({...c,actor:t},"move")
    assert.equal(hp-t.currentHP,6)
    c.start(t)
    assert.equal(hp-t.currentHP,6)
    state.round++
    c.start(t)
    assert.equal(hp-t.currentHP,12)
    actor.srdDropped=new Set(["ptest"])
    state.round++
    c.start(t)
    assert.equal(hp-t.currentHP,12)
})
