import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat} from "./equipment.mjs"
import {proficiencyGroups} from "../../scripts/origins/grants.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const blade=(technique="finesse",second="opportunity")=>feat(1490,{technique,second})
const hammer=(technique="graze",second="push")=>feat(1520,{technique,second})
const sword=()=>weapon("longsword","1d8")
const maul=(id="warhammer",props=["ver"])=>weapon(id,"1d8",props,{damage:{parts:[["1d8+3","bludgeoning"]]}})

test("группы Ребреи для выбора мастерства и базовые идентификаторы из пака",()=>{
    const groupsFor=id=>proficiencyGroups({weaponProf:{value:[id]}},{}).weapons
    assert.ok(groupsFor("whip").includes("rogue"))
    assert.ok(!groupsFor("whip").includes("chain"))
    assert.ok(!groupsFor("rapier").includes("rogue"))
    assert.ok(groupsFor("warpick").includes("brute"))
    assert.ok(groupsFor("molot-vsadnika").includes("hammer"))
    const c=equipped([feat(1678,{technique:"reach"}),weapon("kinzhal-na-tsepi","1d4",[]),weapon("whip","1d4",["fin","rch"])])
    assert.equal(c.get("kinzhal-na-tsepi").reach,10)
    assert.equal(c.get("whip").reach,10)
})
test("Клинки дают фехтовальное одноручным мечам и отдельный выбор для инициативы",()=>{
    const c=equipped([sword(),blade("finesse","step"),weapon("greatsword","2d6",["two"]),maul()])
    assert.equal(c.actor.initiativeBonus,4)
    assert.ok(c.get("longsword").attacks[0].tags.includes("finesse"))
    assert.ok(!c.get("greatsword").tags.includes("finesse"))
    assert.ok(!c.get("warhammer").tags.includes("finesse"))
    c.doc.system.abilities.dex={mod:5,value:20}
    const updated=()=>FoundryActorAdapter.fromActor(c.doc,{team:"party"}).actions.find(a=>a.sourceId==="longsword")
    assert.equal(updated().attackBonus,9)
    assert.ok(updated().tags.includes("dex") && !updated().tags.includes("str"))
    assert.equal(updated().damageFormula,"1d8+3")
    c.doc.items[0].system.damage.parts[0][0]="1d8+@mod"
    assert.equal(updated().damageFormula,"1d8+5")
    assert.equal(equipped([sword(),blade()]).actor.initiativeBonus,2)
})
test("смена группы универсального оружия заменяет исходную группу и переживает пресет",()=>{
    const c=equipped([weapon("quarterstaff"),feat(1947,{weaponGroup:"sword"}),blade(),feat(1480,{technique:"butt",poleReaction:"enter"})])
    const a=c.get("quarterstaff")
    assert.ok(a.tags.includes("finesse"))
    assert.match(a.damageFormula,/1d8/)
    assert.ok(!c.get("quarterstaff","bonus"))
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
    const alt=equipped([weapon("quarterstaff"),blade(),feat(1947)])
    assert.ok(!alt.get("quarterstaff").tags.includes("finesse"))
})

import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {strike} from "./fixture.mjs"
function roll(c,a,d20=11,part={},who=c.actor,target=c.target){
    const action=typeof a==="string"?c.get(a):a
    c.roller.die=s=>s===20?d20:3
    return c.sim.resolveAttackDamage(c.state,who,target,action,c.roller,c.roundStats,{...action.attacks[0],...part})
}
test("Молот наносит только Силу мимо КД, толчок за попадание ограничен ходом и размером",()=>{
    const c=equipped([maul(),sword(),hammer()])
    assert.equal(roll(c,"warhammer",2),false)
    assert.equal(c.target.currentHP,117)
    roll(c,"longsword",2)
    assert.equal(c.target.currentHP,117)
    roll(c,"warhammer",12)
    assert.equal(c.target.position.x,3)
    c.target.position.x=2
    roll(c,"warhammer",12)
    assert.equal(c.target.position.x,2)
    c.state.srdTurn++
    c.target.srd.sizeRank=5
    roll(c,"warhammer",12)
    assert.equal(c.target.position.x,2)
})
test("Сокрушающий удар убирает БМ только с одной попытки, снижает КД до конца следующего хода",()=>{
    const c=equipped([maul(),hammer("stagger","crush")])
    assert.ok(!roll(c,"warhammer",8))
    assert.ok(roll(c,"warhammer",8))
    assert.equal(getArmorClass(c.target),13)
    const modes=[]
    const base=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=m=>{modes.push(m);return base(m)}
    for(let i=0;i<2;i++)roll(c,strike(),12,{},c.target,c.actor)
    assert.ok(modes[0].disadvantage && !modes[1].disadvantage)
    c.state.srdTurn++
    assert.ok(roll(c,"warhammer",14))
    assert.equal(getArmorClass(c.target),10)
    c.event(c,"end")
    assert.equal(getArmorClass(c.target),10)
    c.state.srdTurn+=2
    c.state.round++
    c.start(c.actor)
    c.event(c,"end")
    assert.equal(getArmorClass(c.target),13)
    c.state.srdTurn++
    assert.ok(roll(c,"warhammer",8))
    assert.equal(getArmorClass(c.target),13)
})
test("Мечи дают преимущество и МУ 1 на провоцированной атаке, разрез расходует бонус только в свой ход",()=>{
    const c=equipped([sword(),blade()])
    const modes=[]
    const base=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=m=>{modes.push(m);return base(m)}
    c.start(c.target)
    roll(c,"longsword",12,{opportunity:true})
    assert.equal(c.target.currentHP,111)
    assert.ok(modes[0].advantage)
    assert.ok(!c.actor.bonusSpent)
    c.state.srdTurn++
    c.start(c.actor)
    roll(c,"longsword",20)
    assert.ok(c.actor.bonusSpent && effect(c.target,"blade-cut"))
    roll(c,"longsword",11)
    assert.ok(modes.at(-1).advantage)
    c.state.srdTurn++
    c.start(c.actor)
    assert.ok(!effect(c.target,"blade-cut"))
})
test("Мастер цепного оружия получает +2 только против рукотворного доспеха",()=>{
    const c=equipped([weapon("flail","1d8",[]),feat(1678,{technique:"armor"})])
    const n=11-c.get("flail").attackBonus
    assert.equal(roll(c,"flail",n),false)
    c.target.srd.armored=true
    assert.equal(roll(c,"flail",n),true)
})

import {fighter} from "../srd/duel.mjs"
test("ответ одноручным мечом входит в ту же реакцию Щита только при изменении исхода",()=>{
    for(const [n,id,dmg] of [[8,"longsword",6],[4,"longsword",0],[10,"longsword",6],[8,"greatsword",0]]){
        const c=equipped([id==="longsword"?sword():weapon(id,"2d6",["two"]),blade("riposte")])
        const mage=fighter("mage","party",["shield"])
        c.actor.actions.push(...mage.actions)
        c.actor.spellSlots=mage.spellSlots
        c.start(c.target)
        assert.ok(!roll(c,strike(),n,{},c.target,c.actor))
        assert.equal(c.actor.spellSlots[1].value,n>=8?1:2)
        assert.equal(c.target.currentHP,120-dmg)
        assert.equal(c.actor.reactionAvailable,n<8)
    }
})

import {srdCanTarget,push,has} from "../../scripts/srd/core.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
test("Скрученный может двигаться внутри досягаемости, выйти и вытолкнуть за неё нельзя",()=>{
    for(const scene of [false,true]){
        const c=equipped([weapon("flail","1d8",[]),feat(1678,{technique:"reach"})])
        const {target,actor,state,sim}=c
        const action=c.get("flail")
        if(scene){
            actor.position={x:1,y:1,elevation:0,levelId:"base"}
            target.position={x:2,y:1,elevation:0,levelId:"base"}
            target.start=true
            startEncounter(sim,state,captureScene({id:"test",width:1400,height:1400,grid:{type:1,size:100,distance:5,units:"ft"},
                levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}}))
        }
        assert.ok(roll(c,"flail",12))
        assert.ok(!has(target,"grappled"))
        assert.ok(!srdCanTarget(actor,fighter("third","enemy"),action))
        assert.ok(srdCanTarget(actor,target,action))
        push({...c,action},target,20)
        assert.equal(target.position.x,3)
        const away=fighter("beyond","party",[],{position:{...target.position,x:9}})
        c.start(target)
        target.movementSpent=target.diagonalSteps=0
        sim.moveTowardTargetRange(state,target,away,5,c.roller,c.roundStats)
        assert.ok(sim.distance(state,actor,target)<=10)
        c.roller.die=s=>s===20?1:3
        actor.currentHP=0
        c.event(c,"drop")
        assert.ok(srdCanTarget(actor,away,action))
        assert.ok(!target.chainTether)
    }
})
test("Скрученный тратит действие на освобождение, удержание прекращается при успехе",()=>{
    const c=equipped([weapon("flail","1d8",[]),feat(1678,{technique:"reach"})])
    roll(c,"flail",13)
    c.start(c.target)
    const rolls=[20,1]
    c.roller.die=()=>rolls.shift()??1
    assert.ok(c.event({...c,actor:c.target},"escape"))
    assert.ok(!c.actor.chainHold && !c.target.chainTether)
    assert.equal(c.target.actionUses.Escape,1)
})

const brute=(technique,second)=>feat(1464,{technique,second})
const club=()=>weapon("mace","1d6",[])
test("Мастер грубого оружия даёт две разные техники, засаду и стойку до конца следующего хода",()=>{
    const c=equipped([club(),brute("ambush","guard")])
    c.actor.sneaking=true
    c.actor.sneakingFrom=new Set([c.target.id])
    roll(c,"mace")
    assert.equal(c.target.currentHP,110)
    assert.equal(getArmorClass(c.actor),17)
    assert.ok(c.actor.bonusSpent)
    c.event(c,"end")
    c.state.srdTurn++
    c.start(c.actor)
    c.event(c,"end")
    assert.equal(getArmorClass(c.actor),16)
    const other=equipped([club(),brute("guard","guard")])
    assert.equal(other.actor.srd.origins.rules["brute-weapon"].length,1)
})
test("Выдержка мощи включается только после хода без атак, Запутанный запрещает совмещать действия",()=>{
    const c=equipped([club(),brute("patient","daze")])
    const modes=[]
    const base=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=m=>{modes.push(m);return base(m)}
    c.start(c.actor)
    roll(c,"mace")
    assert.ok(!modes.at(-1).advantage)
    c.state.srdTurn++
    c.start(c.actor)
    c.state.srdTurn++
    c.start(c.actor)
    roll(c,"mace",20)
    assert.ok(modes.at(-1).advantage)
    assert.ok(c.actor.bonusSpent && c.target.originDazed)
    c.state.srdTurn++
    c.start(c.target)
    c.target.actions=[strike()]
    c.target.actionSlotsRemaining=1
    c.sim.resolveTurnAction(c.state,c.target,c.target.actions[0],c.roller,c.roundStats)
    assert.ok(c.target.bonusSpent)
    c.event({...c,actor:c.target},"end")
    assert.ok(!c.target.originDazed)
})
test("Мастер-разбойник меняет критическое попадание на Сдержанного до конца хода цели",()=>{
    const c=equipped([weapon("dagger","1d4",["fin"]),feat(1441,{technique:"stealth",trick:"slow"})])
    const speed=c.target.speed
    roll(c,"dagger",20)
    assert.equal(c.target.currentHP,114)
    assert.equal(c.target.speed,Math.floor(speed/2))
    c.state.srdTurn++
    c.start(c.target)
    c.event({...c,actor:c.target},"end")
    assert.equal(c.target.speed,speed)
})
test("разбойничье оружие даёт проверку скрытности только при дальнем попадании из засады",()=>{
    for(const [face,hide,active,lit=false] of [[16,19,true],[16,1,false],[1,19,false],[16,19,false,true]]){
        const c=equipped([weapon("dart","1d4",["fin"],{actionType:"rwak",type:{value:"simpleR",baseItem:"dart"},range:{value:20,long:60}}),
            feat(1441,{technique:"stealth",trick:"slow"})])
        c.actor.position={x:1,y:1,elevation:0,levelId:"base"}
        c.target.position={x:4,y:1,elevation:0,levelId:"base"}
        c.actor.senses={darkvision:60}
        c.target.start=true
        startEncounter(c.sim,c.state,captureScene({id:"test",width:1400,height:1400,grid:{type:1,size:100,distance:5,units:"ft"},
            levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:lit,bright:true}}}))
        c.actor.sneaking=true
        c.actor.sneakingFrom=new Set([c.target.id])
        const action=c.get("dart")
        let checked=false
        c.roller.die=s=>s===20?checked?hide:(checked=true,face):1
        c.state.options.useAdvantage=false
        c.attack(action)
        assert.equal(c.actor.sneaking,active)
    }
})

test("Выбор для провоцированного удара мечом. Можно заменить МУ 1 на Сдержанный 15 с тем же преимуществом",()=>{
    const c=equipped([sword(),blade("finesse","hinder")])
    c.target.speed=30
    c.start(c.target)
    const modes=[]
    const base=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=m=>{modes.push(m);return base(m)}
    roll(c,"longsword",12,{opportunity:true})
    assert.ok(modes[0].advantage)
    assert.equal(c.target.currentHP,114)
    assert.equal(c.target.speed,15)
    c.state.srdTurn++
    c.event({...c,actor:c.target},"end")
    assert.equal(c.target.speed,30)
})
