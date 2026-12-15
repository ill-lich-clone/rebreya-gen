import test from "node:test"
import assert from "node:assert/strict"

import {feat,equipped,weapon} from "./equipment.mjs"
import {payShot,previewShots,shotPart} from "../../scripts/srd/weapon-skills.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
const goblin={type:"race",id:"goblin",system:{},flags:{"rebreya-main":{sourceType:"race",raceId:"гоблины"}}}
const bow=()=>weapon("longbow","1d8",["amm","two"],{type:{value:"martialR",baseItem:"longbow"},range:{value:60,long:300,units:"ft"},
    actionType:"rwak",ammunition:{type:"arrow"}})
const arrows=(n=20,id="quiver",effect)=>({type:"consumable",id,name:"Стрелы",system:{type:{value:"ammo",subtype:"arrow"},quantity:n},
    ...effect&&{flags:{"rebreya-gen":{originAmmo:effect}}}})
const sharpened=(id,...items)=>equipped([goblin,feat(2501,{sharpened:id}),...items])
const shot=(a,w)=>shotPart(w.attacks[0],payShot(a,w,()=>{}))
const value=(c,p)=>c.roller.roll(p.damageParts[0].formula)
test("Мастер кустарник усиливает ровно один клинок без придания магических свойств. Выбор не по названию",()=>{
    const doc=weapon("longsword"),raw=JSON.stringify(doc)
    const naked=sharpened(undefined,doc,weapon("dagger")),c=sharpened("longsword",doc,weapon("dagger"))
    for(const id of ["longsword","dagger"]){
        const w=c.get(id),basic=naked.get(id)
        assert.equal(w.attackBonus,basic.attackBonus+Number(id==="longsword"))
        assert.equal(value(c,w),value(c,basic)+Number(id==="longsword"))
        assert.equal(w.tags.includes("magicWeapon"),false)
        for(const part of w.attacks)assert.equal(part.attackBonus,w.attackBonus)
    }
    assert.equal(JSON.stringify(doc),raw)
    assert.equal(sharpened("mace",weapon("mace")).get("mace").attackBonus,sharpened(null,weapon("mace")).get("mace").attackBonus)
})
test("Заточка одного колчана на 20 стрел работает и в предварительной оценке. Не добавляет стрел и не зачаровывает их",()=>{
    const c=sharpened("quiver",bow(),arrows(22),weapon("dagger"))
    const {actor:a}=c,w=c.get("longbow")
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    const saved=JSON.stringify(w)
    for(let n=0;n<22;n++){
        const before=a.pools["quantity:quiver"]
        const forecast=previewShots({actor:a},{...w,attacks:[w.attacks[0],w.attacks[0]]})
        assert.equal(a.pools["quantity:quiver"],before)
        const p=shot(a,w),expected=Number(n<20)
        assert.equal(p.attackBonus,w.attacks[0].attackBonus+expected)
        assert.equal(value(c,p),value(c,w.attacks[0])+expected)
        assert.equal(forecast[0].attackBonus,p.attackBonus)
        if(n===19)assert.equal(forecast[1].attackBonus,w.attacks[0].attackBonus)
        assert.ok(!p.tags.includes("magicWeapon"))
    }
    assert.equal(a.pools["quantity:quiver"],0)
    assert.equal(JSON.stringify(w),saved)
})
test("Складывается с зачарованием самих стрел только на выбранной стопке, без черты не действует",()=>{
    const q=arrows(1)
    q.system.magicalBonus=2
    const c=sharpened("quiver",bow(),q,arrows(2,"plain")),w=c.get("longbow")
    const first=shot(c.actor,w)
    assert.equal(first.attackBonus,w.attacks[0].attackBonus+3)
    assert.ok(first.tags.includes("magicWeapon"))
    assert.equal(shot(c.actor,w).attackBonus,w.attacks[0].attackBonus)
    const plain=equipped([feat(2501,{sharpened:"quiver"}),bow(),q])
    const normal=plain.get("longbow")
    assert.equal(shot(plain.actor,normal).attackBonus,normal.attacks[0].attackBonus+2)
})

test("Число в bonus стандартного урона персонажа не заменяет Силу. Готовая, ручная и плоская формулы сохраняются",()=>{
    for(const [base,expected] of [
        [{number:1,denomination:8,bonus:"1"},9],
        [{number:1,denomination:8,bonus:"-1",formula:"1d8 - 1"},7],
        [{number:1,denomination:8,bonus:"1",custom:{enabled:true,formula:"1d8 + 1"}},6],
        [{formula:"1d8 + @mod + 1"},9],
        [{formula:"1d8 + 5"},10],
        [{number:0,denomination:0,bonus:"5"},5]
    ]){
        const w=weapon("longsword","1d8",[],{damage:{base:{...base,types:["slashing"]}},
            activities:{swing:{_id:"swing",type:"attack",attack:{type:{value:"melee",classification:"weapon"}},
                damage:{includeBase:true,parts:[]},activation:{type:"action"}}}})
        const c=equipped([w])
        assert.equal(value(c,c.get("longsword")),expected,JSON.stringify(base))
    }
})

import {fighter} from "../srd/duel.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"

const special=(kind,roll=.5)=>{
    const c=equipped([bow(),arrows(1,"a",kind),arrows(2,"b")])
    c.target.position.x=6
    c.w=c.get("longbow")
    c.roller=new DiceRoller(()=>roll)
    c.shoot=()=>c.attack(c.w)
    c.near=(id="near",team="enemy",x=7)=>{
        const friend=fighter(id,team,[],{position:{x,y:1}})
        c.state.combatants.push(friend)
        return friend
    }
    return c
}
test("Особый боеприпас привязан к реальной стопке. Промах тратит его без эффекта на следующей стреле",()=>{
    const c=special("blind")
    assert.equal(c.w.srd.ammunition[0].payload,"blind")
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
    c.target.AC=40
    c.shoot()
    c.target.AC=10
    c.shoot()
    assert.equal(c.actor.pools["quantity:a"],0)
    assert.equal(c.actor.pools["quantity:b"],1)
    assert.ok(!c.target.conditions.some(e=>e.id==="blinded"))
})
test("Стрелы +1…+3 не складываются сами с собой, плоская меняет только колющую часть, неизвестная метка игнорируется",()=>{
    for(const n of [1,2,3]){
        const c=special("plus"+n)
        assert.equal(shot(c.actor,c.w).attackBonus,c.w.attackBonus+n)
        assert.equal(shot(c.actor,c.w).attackBonus,c.w.attackBonus)
    }
    const flat=special("flat")
    assert.equal(shot(flat.actor,flat.w).damageParts[0].type,"bludgeoning")
    assert.equal(shot(flat.actor,flat.w).damageParts[0].type,"piercing")
    const unknown=special("plus100")
    assert.equal(unknown.w.srd.ammunition[0].payload,undefined)
    assert.equal(shot(unknown.actor,unknown.w).attackBonus,unknown.w.attackBonus)
})
test("Взрывной делит общий урон 3к6 по индивидуальным спасброскам Ловкости. Цель, союзник и противник в 15 футах",()=>{
    const c=special("burst"),friend=c.near("friend","party",9),far=c.near("far","enemy",10),t=c.target
    friend.saveBonuses.dex=20
    t.saveBonuses.dex=-1
    c.shoot()
    assert.equal(friend.currentHP,114)
    assert.equal(far.currentHP,120)
    assert.equal(t.currentHP,100)
    assert.equal(c.actor.currentHP,84)
    assert.equal(c.actor.pools["quantity:a"],0)
})
test("Слепящий даёт один спасбросок Телосложения с помехой на крите, броня и эффект для следующего попадания не меняются",()=>{
    for(const critical of [false,true]){
        const c=special("blind",critical?.99:.5)
        const modes=[]
        c.roller.d20=mode=>(modes.push(mode),1)
        c.shoot()
        assert.equal(modes.length,1)
        assert.equal(!!modes[0].disadvantage,critical)
        assert.ok(c.target.conditions.some(e=>e.id==="blinded"))
        c.state.srdTurn++
        srdEvent({...c,actor:c.target},"end")
        assert.ok(!c.target.conditions.some(e=>e.id==="blinded"))
    }
})
test("Вампирский лечит, либо выдаёт временные хиты при полном здоровье. Крит бросает две кости",()=>{
    const c=special("vampire")
    c.actor.currentHP=81
    c.shoot()
    assert.equal(c.actor.currentHP,84)
    assert.equal(c.actor.tempHP,0)
    const d=special("vampire",.99)
    d.shoot()
    assert.equal(d.actor.tempHP,12)
})
test("Ледяной уменьшает скорость на 10 или 15 футов и не обездвиживает. Крупнейшие цели исключены",()=>{
    for(const critical of [false,true]){
        const c=special("frost",critical?.99:.5),t=c.target
        t.speed=30
        t.movement.walk=30
        c.shoot()
        assert.equal(t.speed,critical?15:20)
        const e=t.srdEffects.find(e=>e.key==="ammo-frost")
        assert.equal(e.remaining,10)
        detach(c,e)
        assert.equal(t.speed,30)
    }
    const c=special("frost")
    c.target.srd.sizeRank=5
    c.shoot()
    assert.ok(!c.target.srdEffects?.some(e=>e.key==="ammo-frost"))
})
test("Рикошет использует тот же бросок атаки и урона по ближайшему существу. Цели за обычной половиной дальности недоступны",()=>{
    const c=special("ricochet"),near=c.near(),far=c.near("far","enemy",8)
    c.shoot()
    assert.equal(near.currentHP,112)
    assert.equal(far.currentHP,120)
    assert.equal(c.actor.pools["quantity:b"],2)
    assert.equal(c.target.currentHP,112)
    const d=special("ricochet")
    d.actor.position.x=-2
    const out=d.near("out","enemy",13)
    d.shoot()
    assert.equal(out.currentHP,120)
})
test("Защитный даёт временные хиты союзникам в радиусе, пропускает врага, убирает только свои хиты при истечении",()=>{
    const c=special("guard"),ally=c.near("ally","party"),friend=c.near("friend","party",8)
    friend.tempHP=18
    c.shoot()
    assert.equal(ally.tempHP,8)
    assert.equal(friend.tempHP,18)
    assert.equal(c.target.tempHP,0)
    const e=ally.srdEffects.find(e=>e.key==="ammo-guard")
    assert.equal(e.remaining,10)
    detach(c,e)
    assert.equal(ally.tempHP,0)
})
test("Электрический боеприпас оставляет нокаутированного врага стабильным при нуле хитов и не начисляет убийство",()=>{
    const c=special("shock")
    c.target.currentHP=5
    c.shoot()
    assert.equal(c.target.currentHP,0)
    assert.equal(c.target.dead,false)
    assert.equal(c.target.lifeState,"stable")
    assert.equal(c.actor.kills,0)
    assert.ok(c.sim.getWinner(c.state))
})
test("Дымовой перекрывает видимость на сцене до конца следующего хода стрелка",()=>{
    const c=special("smoke"),{sim,state,actor:a,target:t}=c
    state.roller=c.roller
    a.start=t.start=true
    startEncounter(sim,state,captureScene({id:"map",width:1200,height:600,
        grid:{size:100,distance:5,units:"ft",type:1},environment:{globalLight:{enabled:true,bright:true}}}))
    assert.ok(state.world.canSee(a,t))
    c.shoot()
    assert.equal(state.world.canSee(a,t),false)
    srdEvent(c,"end")
    assert.equal(state.world.canSee(a,t),false)
    state.srdTurn++
    srdEvent(c,"end")
    assert.equal(state.world.canSee(a,t),true)
})
test("Обезоруживающий роняет один удерживаемый предмет только при провале спасброска",()=>{
    for(const success of [false,true]){
        const c=special("disarm")
        c.target.saveBonuses.dex=success?12:0
        c.target.srd.heldObjects=[{sourceId:"first",name:"A"},{sourceId:"second",name:"B"}]
        c.shoot()
        assert.equal(c.target.srdDropped?.size??0,success?0:1)
    }
})

test("Крит и только нужная грань к20 вызывают волну дикой магии с явной пометкой для мастера",()=>{
    for(const [rate,expected] of [[.06,true],[.99,true],[.5,false]]){
        const c=special("wild",rate)
        c.shoot()
        assert.equal(c.state.warnings.some(w=>w.includes("Волна дикой магии")),expected)
    }
})
test("За пределами допустимых меток или числа заточенных стрел пресет отклоняется",()=>{
    const c=special("burst")
    for(const patch of [{payload:"xxx"},{sharpened:21},{sharpened:2.4}]){
        const copy=JSON.parse(JSON.stringify(c.actor))
        Object.assign(copy.actions.find(a=>a.id===c.w.id).srd.ammunition[0],patch)
        assert.throws(()=>readPreset(JSON.stringify({combatants:[copy]}),true))
    }
})

test("Начинающий ремесленник добавляет только урон выбранного рукопашного оружия, включая булаву",()=>{
    const prepare=(which,specialty="sharpen")=>equipped([feat(399,{specialty,artisanEdge:which}),weapon("mace"),weapon("spear"),bow(),arrows()])
    const plain=prepare("none")
    for(const [source,specialty,bonus] of [["mace","sharpen",1],["mace","craft",0],["longbow","sharpen",0]]){
        const c=prepare(source,specialty)
        for(const id of ["mace","spear","longbow"]){
            const w=c.get(id),basic=plain.get(id)
            assert.equal(w.attackBonus,basic.attackBonus)
            assert.equal(value(c,w),value(c,basic)+(id==="mace"?bonus:0),source+" "+specialty)
            assert.ok(!w.tags.includes("magicWeapon"))
        }
    }
})
test("Заточка ремесленника расходуется на 20 отдельных стрел, совмещается с заточкой гоблина без второго бонуса к атаке",()=>{
    for(const bush of [false,true]){
        const c=equipped([goblin,feat(399,{specialty:"sharpen",artisanEdge:"quiver"}),
            ...bush?[feat(2501,{sharpened:"quiver"})]:[],bow(),arrows(21)])
        const {actor:a}=c,w=c.get("longbow")
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
        for(let i=0;i<21;i++){
            const estimate=previewShots({actor:a},w)[0],part=shot(a,w)
            assert.equal(part.attackBonus,w.attackBonus+Number(i<20&&bush))
            assert.equal(value(c,part),value(c,w)+(i<20?1+Number(bush):0))
            assert.equal(value(c,estimate),value(c,part))
        }
        assert.equal(a.pools["quantity:quiver"],0)
    }
})

test("В пресет нельзя подмешать заточенные стрелы без соответствующей черты и расхода партии",()=>{
    const c=special("frost")
    for(const field of ["sharpened","artisanEdge"]){
        const hero=JSON.parse(JSON.stringify(c.actor))
        const a=hero.actions.find(a=>a.id===c.w.id)
        a.srd.ammunition[0][field]=1
        a.srd.preparedAmmo=true
        assert.throws(()=>readPreset(JSON.stringify({combatants:[hero]}),true),/Некорректные данные/)
    }
})
