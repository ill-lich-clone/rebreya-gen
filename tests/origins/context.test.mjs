import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {check,checkMode} from "../../scripts/srd/checks.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {originAmount} from "../../scripts/origins/rules.mjs"
import {damage} from "../../scripts/srd/core.mjs"
import {maximumUses} from "../../scripts/origins/documents.mjs"
import {saveAdvantage} from "../../scripts/origins/rolls.mjs"
import {adjustDamageForTraits} from "../../scripts/combat/damage-traits.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"

test("Математик округляет выгодные доли БМ, выдаваемые применения и половину урона по противнику вверх, встречный урон прежний",()=>{
    for(const enabled of [false,true]){
        const c=battle(...enabled?[rule("round-up")]:[]),{actor:a,target:t}=c
        assert.equal(originAmount(a,"half-pb"),enabled?2:1)
        assert.equal(maximumUses({key:"oath-channel",uses:"half-cha"},5,{cha:{value:16}},
            new Map(enabled?[["round-up",1]]:[])),enabled?2:1)
        damage(c,t,9,"acid",.5)
        assert.equal(t.currentHP,enabled?115:116)
        damage({...c,actor:t},a,9,"acid",.5)
        assert.equal(a.currentHP,116)
        const split=parts=>c.sim.finalizeRolledTypedDamage(c.state,t,parts.map(amount=>({type:"fire",amount})),
            {actor:a,action:c.action,multiplier:.5}).total
        assert.equal(split([3,3]),3)
        assert.equal(split([3,2]),enabled?3:2)
    }
})
test("Оба источника знаний камня не складываются сверх компетентности. История аристократа даёт отдельные +2",()=>{
    for(const [expert,original,extra] of [[true,0,6],[false,0,3],[false,1,3],[true,2,0]]){
        const c=battle(rule("stone-history",{expert}),rule("social-history")),a=c.actor
        a.srd.skills={his:{ability:"int",total:4+3*original,proficient:original>=1,expert:original===2}}
        c.roll(.45)
        const n=check(c,a,"int",12,{skill:"his"})
        assert.equal(n,16+3*original)
        assert.equal(check(c,a,"int",12,{skill:"his",activity:"stonework"}),n+extra)
    }
})
test("Аристократ помогает союзнику ровно один раз, только на проверке Харизмы, когда реакция может исправить результат",()=>{
    const c=battle(rule("aristocratic-charm",{uses:1,range:30})),a=c.actor
    rememberDefenders(c.state,a,()=>5)
    const ally=c.ally("baron")
    c.roll(.45)
    const roll=(stat,dc)=>check(c,ally,stat,dc,{total:0})
    assert.equal(roll("wis",13),10)
    assert.equal(roll("cha",14),10)
    assert.equal(roll("cha",10),10)
    assert.equal(a.reactionAvailable,true)
    assert.equal(roll("cha",13),13)
    assert.ok(!a.reactionAvailable)
    assert.equal(a.pools["origin:aristocratic-charm"],0)
    assert.equal(roll("cha",13),10)
})
test("Знания о веществе и инструментах требуют конкретной проверки, владение и половина БМ не начисляются повторно",()=>{
    const c=battle(rule("chemistry"),rule("tool-dabbler"),rule("book-check",{bonus:2}),rule("calm-mind"),
        rule("etiquette"),rule("religious-social")),a=c.actor
    c.roll(.45)
    const roll=(activity,extra={})=>check(c,a,"int",5,{total:0,activity,...extra})
    assert.equal(roll("other"),10)
    assert.equal(roll("chemistry",{tool:"alchemist"}),13)
    assert.equal(roll("chemistry",{trained:true}),11)
    assert.equal(roll("other",{tool:"smith"}),11)
    assert.equal(roll("other",{tool:"smith",trained:true}),10)
    assert.equal(roll("text"),12)
    const mode=(ability,activity,skill)=>checkMode(c,a,ability,{activity,skill}).advantage
    assert.ok(mode("int","puzzle"))
    assert.ok(!mode("str","puzzle"))
    assert.ok(mode("cha","etiquette","dec"))
    assert.ok(mode("wis","faith","ins"))
    assert.ok(!mode("wis","faith","prc"))
})
test("Исследователь подземелий получает преимущество против ловушки, сопротивляется только рукотворной и не видит сквозь двери",()=>{
    const c=battle(rule("dungeon"))
    for(const [trap,bonus,amount] of [[undefined,false,9],["natural",true,9],["constructed",true,4]]){
        const action={srd:{trap},tags:["feature"]}
        assert.equal(saveAdvantage(c.actor,"dex",action),bonus)
        assert.equal(adjustDamageForTraits(9,"fire",c.actor,false,undefined,false,action),amount)
        const parts=[{type:"fire",amount:9}]
        assert.equal(c.sim.finalizeRolledTypedDamage(c.state,c.actor,parts,{action}).total,amount)
    }
    assert.ok(checkMode(c,c.actor,"wis",{skill:"prc",activity:"secret-door"}).advantage)
    assert.ok(!checkMode(c,c.actor,"wis",{skill:"prc",activity:"sight"}).advantage)
})

test("Ловушки импортируются из явной отметки действия Foundry, слово в названии само по себе не считается признаком",()=>{
    for(const trap of ["natural","constructed",undefined,"invalid"]){
        const feat={id:"hazard",name:"Ядовитая ловушка",type:"feat",flags:{"rebreya-gen":{trap}},
            system:{activities:{test:{type:"save",activation:{type:"action"},save:{ability:["dex"],dc:{formula:"12"}},
                damage:{parts:[{number:1,denomination:6,types:["poison"]}]}}}}}
        const npc={id:"hazards",type:"npc",name:"Поле",system:{details:{cr:1},attributes:{hp:{value:10},ac:{value:10}}},items:[feat]}
        const a=Adapter.fromActor(npc,{team:"enemy",trial:true})
        const action=a.actions.find(x=>x.sourceId==="hazard")
        assert.ok(action)
        assert.equal(action.srd?.trap,trap==="invalid"?undefined:trap)
    }
})

import {pairedArmor} from "../../scripts/origins/paired.mjs"
import {wildStrike} from "../../scripts/origins/maneuvers.mjs"
import {equipped,weapon,feat} from "./equipment.mjs"
test("Дробные бонусы стилей на импортированном листе и в ходе атаки используют правило Математика",()=>{
    const bow=weapon("shortbow","1d6",[],{type:{baseItem:"shortbow",value:"simpleR"},actionType:"rwak",range:{units:"ft",value:80}})
    const make=extra=>{
        const doc=equipped([bow,...extra],5).doc
        doc.system.attributes.prof=3
        return Adapter.fromActor(doc,{team:"party",trial:true})
    }
    const attack=a=>a.actions.find(x=>x.sourceId==="shortbow").attackBonus
    const base=attack(make([]))
    for(const math of [false,true]){
        const a=make([feat(2765),...math?[feat(334)]:[]])
        assert.equal(attack(a)-base,math?2:1)
        a.actions=[strike({tags:["offhand"],srd:{mainHand:"primary"},sourceId:"backup"})]
        assert.equal(pairedArmor(a),math?2:1)
        assert.equal(wildStrike(a,{tags:["unarmed"]},{}).damageBonus,math?5:4)
    }
})

test("Криминальная репутация, законы, доктрины и маскировка работают только в заданном контексте",()=>{
    const c=battle(rule("criminal-benefits",{mode:"law"}),rule("criminal-benefits",{mode:"contacts"}),
        rule("command",{mode:"strategy"}),rule("skill-advantage",{skills:["dec"],circumstance:"impersonation"}),
        rule("archive-spell"),rule("crime-leader"),rule("steal"))
    c.roll(.05)
    const adv=(skill,activity)=>!!checkMode(c,c.actor,"cha",{skill,activity}).advantage
    const rolled=(ability,skill,activity,other={})=>check(c,c.actor,ability,1,{skill,activity,total:0,...other})
    assert.ok(!adv("dec","general"))
    assert.ok(adv("dec","impersonation"))
    assert.ok(adv("dec","crime"))
    assert.ok(adv("itm","subordinate"))
    assert.ok(!adv("itm","crime"))
    assert.equal(rolled("cha","dec","law"),8)
    assert.equal(rolled("cha","per","law"),2)
    assert.equal(rolled("int","inv","strategy"),4)
    assert.equal(rolled("int","inv","strategy",{archiveMinutes:10}),6)
    assert.equal(rolled("dex","slt","steal",{guarded:true}),2)
    const n=battle()
    n.roll(.05)
    assert.equal(check(n,n.actor,"dex",1,{skill:"slt",total:0,activity:"steal",guarded:true}),-3)
})

test("Условия проверок вне боя не дают безусловное преимущество на тот же навык",()=>{
    const cases=[
        ["planar-guide","wis","sur","known-plane"],["lawyer","cha","dec","known-law"],
        ["fishing","wis","sur","food"],["merchant","wis","ins","trade"],["merchant","cha","per","trade"],
        ["astronomy","int","nat","cosmos"],["astronomy","int","his","cosmos"],
        ["domain-spells","int","rel","domain-history"],["adventurous","int",undefined,"cartography"],
        ["politician","int","his","precedent",{mode:"history"}]
    ]
    for(const [key,ability,skill,activity,params] of cases){
        const c=battle(rule(key,params))
        const adv=v=>!!checkMode(c,c.actor,ability,{skill,activity:v}).advantage
        assert.ok(adv(activity),key)
        assert.ok(!adv("combat"),key)
        if(key!=="domain-spells" && key!=="adventurous")assert.ok(!checkMode(c,c.actor,"dex",{activity,skill}).advantage,key)
    }
})
test("Варщик получает преимущество на проверки Мудрости и Харизмы, спасброски и другие проверки без бонуса",()=>{
    const c=battle(rule("brewer"))
    for(const k of ["str","dex","con","int","wis","cha"]){
        assert.equal(!!checkMode(c,c.actor,k,{}).advantage,k==="wis"||k==="cha",k)
        assert.ok(!saveAdvantage(c.actor,k,c.action))
    }
})
test("Политик различает выступление и обращение к собеседнику своего или младшего ранга",()=>{
    const c=battle(rule("politician",{mode:"speech"}),rule("politician",{mode:"network"}))
    c.roll(.5)
    const value=(opts={},ability="cha")=>check(c,c.actor,ability,10,opts)
    const plain=value()
    for(const ability of ["wis","cha","int"]){
        assert.equal(value({activity:"speech"},ability)-value({},ability),ability==="int"?0:2)
    }
    assert.equal(value({activity:"conversation",rank:3,targetRank:3}),plain+3)
    assert.equal(value({activity:"conversation",rank:3,targetRank:2}),plain+3)
    assert.equal(value({activity:"conversation",rank:3,targetRank:4}),plain)
    assert.equal(value({activity:"conversation"}),plain)
})

test("Бой не использует эффекты, доступные только при работе с напарником",()=>{
    for(const [specialty,ix,key] of [["brewer",1345,"brewer"],["expert",1369,"expert-alchemy"]]){
        const c=equipped([feat(342,{partner:specialty}),feat(598),feat(ix)])
        assert.ok(!c.actor.srd.origins.rules[key])
        const solo=equipped([feat(342,{partner:specialty}),feat(598),feat(ix),feat(963)])
        assert.ok(solo.actor.srd.origins.rules[key])
    }
})
