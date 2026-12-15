import assert from "node:assert/strict"
import { CombatActionModel } from "../scripts/combat-simulator.mjs"
import { srdEvent } from "../scripts/srd/effects.mjs"
import { effect, has } from "../scripts/srd/core.mjs"
import { monkAttack } from "../scripts/srd/monk.mjs"

function weaponCheck(ctx,action) {
    const {actor,sim,target,state,key,roller,other}=ctx
    const hit=(options={})=>srdEvent({...ctx,action},"attack",{target,action,attackPart:action.attacks[0],...options})
    const hasPart=(formula,type)=>part=>part.formula===String(formula) && (!type || part.type===type)
    const damage=a=>sim.rollDamageParts(roller,a.attacks[0],a)[0].amount
    switch(key) {
        case "archery": {
            const item=ctx.template.items.find(i=>i.type==="weapon" && ["longbow","shortbow"].includes(i.system.type?.baseItem))
            assert.ok(item,"Archery requires a bow in the template")
            const bow=actor.actions.find(a=>a.sourceId===item.id && a.tags.includes("ranged") && a.tags.includes("weaponAttack"))
            assert.ok(bow?.attacks.length,"Archery requires shots from the matching bow")
            const magic=Number(item.system.magicalBonus??0)
            const expected=actor.abilityMods.dex+actor.proficiencyBonus+2+magic
            for(const part of bow.attacks) assert.equal(part.attackBonus,expected)
            break
        }
        case "dueling": assert.equal(damage(action),3+actor.abilityMods.str+2); break
        case "two-weapon-fighting": {
            const off=actor.actions.find(a=>a.type==="attack" && a.actionSlot==="bonus")
            assert.equal(damage(off),2+actor.abilityMods.str)
            break
        }
        case "great-weapon-fighting": {
            const rolls=[1,6,3]
            roller.die=()=>rolls.shift()
            assert.equal(damage(action),6+3+actor.abilityMods.str)
            assert.equal(rolls.length,0)
            break
        }
        case "brutal-critical":
            assert.ok(hit({critical:true}).some(hasPart(12,"slashing")))
            assert.ok(!hit().some(hasPart(12)))
            break
        case "sneak-attack":
            assert.ok(!hit({disadvantage:true}).some(hasPart("10d6")))
            assert.ok(hit({advantage:true}).some(hasPart("10d6")))
            assert.ok(!hit({advantage:true}).some(hasPart("10d6")))
            break
        case "colossus-slayer":
            assert.ok(!hit().some(hasPart("1d8")))
            target.currentHP--
            assert.ok(hit().some(hasPart("1d8")))
            assert.ok(!hit().some(hasPart("1d8")))
            break
        case "foe-slayer":
            target.srd.kind=actor.srd.choices["favoredEnemy-1"]
            assert.ok(target.srd.kind && hit().some(hasPart(actor.abilityMods.wis)))
            assert.ok(!hit().some(hasPart(actor.abilityMods.wis)))
            break
        case "divine-strike":
            assert.ok(hit().some(hasPart("2d8","radiant")))
            assert.ok(!hit().some(hasPart("2d8","radiant")))
            break
        case "divine-smite": {
            const before=actor.spellSlots[1].value
            target.srd.kind="undead"
            const parts=sim.collectOnHitRiders(state,actor,target,action,action.attacks[0],{critical:true})
            assert.ok(parts.length===1 && parts.some(hasPart("3d8","radiant")))
            assert.equal(actor.spellSlots[1].value,before-1)
            break
        }
        case "radiant-strikes":
            actor.spellSlots={}
            assert.ok(hit().some(hasPart("1d8","radiant")))
            break
        case "lifedrinker": assert.ok(hit().some(hasPart(actor.abilityMods.cha,"necrotic"))); break
        case "horde-breaker": {
            const miss=()=>srdEvent({...ctx,action},"miss",{target,action})
            miss()
            const hp=other.currentHP
            assert.ok(hp<other.maxHP)
            miss()
            assert.equal(other.currentHP,hp)
            break
        }
        case "thirsting-blade":
            assert.ok(action.tags.includes("pact-weapon") && action.attacks.length===2)
            assert.equal(actor.actions.find(a=>a.tags.includes("ranged") && a.tags.includes("weaponAttack")).attacks.length,1)
            break
        case "empowered-strikes":
        case "pact-of-the-blade": {
            assert.ok(action.tags.includes(key==="pact-of-the-blade"?"pact-weapon":"unarmed"))
            const parts=sim.rollDamageParts(roller,action.attacks[0],action)
            target.resistances=[parts[0].type]
            target.srd.magicBypass={dr:true}
            assert.equal(sim.finalizeRolledTypedDamage(state,target,parts).total,parts[0].amount)
            parts[0].magical=false
            assert.equal(sim.finalizeRolledTypedDamage(state,target,parts).total,Math.floor(parts[0].amount/2))
            break
        }
        case "stunning-strike": {
            const pool=actor.srd.poolKeys["monks-focus"]
            actor.pools[pool]=1
            hit()
            assert.ok(has(target,"stunned"))
            assert.equal(actor.pools[pool],0)
            break
        }
        case "open-hand-technique": {
            const flurry=actor.actions.find(a=>a.srd?.key==="flurry-of-blows")
            const strike=monkAttack({...ctx,action:flurry,key:"flurry-of-blows"})
            actor.pools[actor.srd.poolKeys["monks-focus"]]=0
            srdEvent({...ctx,action:strike},"attack",{target,action:strike,attackPart:strike})
            assert.ok(has(target,"prone"))
            break
        }
        case "dark-ones-blessing":
            target.currentHP=0
            srdEvent({...ctx,action},"afterDamage",{target,action,damage:8})
            assert.equal(actor.tempHP,20+actor.abilityMods.cha)
            break
        case "hurl-through-hell": {
            const bolt=actor.actions.find(a=>a.srd?.key==="eldritch-blast")
            const pool=actor.srd.poolKeys[key]
            srdEvent({...ctx,action:bolt},"attack",{target,action:bolt,attackPart:bolt.attacks[0] ?? bolt})
            assert.ok(effect(target,"hurl-through-hell"))
            assert.equal(actor.pools[pool],0)
            srdEvent(ctx,"end")
            assert.ok(effect(target,"hurl-through-hell"))
            state.srdTurn++
            srdEvent(ctx,"end")
            assert.ok(!effect(target,"hurl-through-hell"))
            assert.equal(target.currentHP,target.maxHP-40)
            break
        }
        default:return
    }
    return "attack"
}

function defense(ctx) {
    const {key,actor,sim,state,target,other,ally,roller,roundStats}=ctx
    const action=target.actions[0]
    const opponent={...ctx,actor:target,action}
    const incoming=(phase,extra={})=>srdEvent(opponent,phase,{target:actor,action,attackPart:action.attacks[0],...extra})
    switch(key) {
        case "protection": {
            const mode={}
            incoming("attackMode",{target:ally,mode})
            assert.ok(mode.disadvantage && !actor.reactionAvailable)
            break
        }
        case "elusive": {
            const mode={advantage:true}
            incoming("attackMode",{mode})
            assert.ok(!mode.advantage)
            break
        }
        case "escape-the-horde": {
            let disadvantage=false
            const roll=roller.d20Result.bind(roller)
            roller.d20Result=mode=>{disadvantage=mode.disadvantage;return roll(mode)}
            sim.resolveAttackDamage(state,target,actor,action,roller,roundStats,{...action.attacks[0],opportunity:true})
            assert.ok(disadvantage)
            break
        }
        case "deflect-attacks":
        case "uncanny-dodge": {
            // The monk also has Tranquility. Make this opponent pass the ward,
            // so neither shot can be redirected to the nearby ally.
            target.saveBonuses.wis=30
            const shot=new CombatActionModel({id:"incoming",name:"Проверка реакции",type:"attack",
                tags:["ranged","weaponAttack","projectile","dex"],attackBonus:40,damageFormula:"18",damageType:"piercing"})
            const damageTaken=()=>{
                const hp=actor.currentHP
                assert.ok(sim.resolveAttackDamage(state,target,actor,shot,roller,roundStats))
                return hp-actor.currentHP
            }
            const focus=actor.srd.poolKeys["monks-focus"]
            const ki=actor.pools[focus],before=target.currentHP
            assert.equal(damageTaken(),key==="deflect-attacks"?0:9)
            assert.ok(!actor.reactionAvailable)
            assert.equal(damageTaken(),18)
            if (key==="deflect-attacks") {
                assert.ok(ki>0 && actor.pools[focus]===ki-1)
                assert.ok(target.currentHP<before)
                actor.reactionAvailable=true
                const attackPart={...shot.attacks[0],tags:["ranged","weaponAttack","oversized"]}
                assert.ok(sim.resolveAttackDamage(state,target,actor,shot,roller,roundStats,attackPart))
                assert.ok(!actor.reactionAvailable)
                assert.equal(actor.pools[focus],ki-1)
            }
            break
        }
        case "retaliation":
            incoming("afterDamage",{damage:8})
            assert.ok(!actor.reactionAvailable && target.currentHP<target.maxHP)
            break
        case "giant-killer":
            target.size.width=2
            incoming("miss")
            assert.ok(!actor.reactionAvailable && target.currentHP<target.maxHP)
            break
        case "stand-against-the-tide":
            incoming("miss")
            assert.ok(!actor.reactionAvailable && other.currentHP<other.maxHP)
            break
        case "multiattack-defense": {
            const bonus=()=>incoming("attackBonus",{margin:2,d20:10})
            incoming("afterDamage",{damage:8})
            assert.equal(bonus(),-4)
            state.srdTurn++
            assert.equal(bonus(),0)
            break
        }
        case "tranquility":
        case "natures-sanctuary": {
            if (key==="natures-sanctuary") target.srd.kind="beast"
            const attack={...action.attacks[0],attackBonus:40,opportunity:true}
            let rolls=0
            const roll=roller.d20Result.bind(roller)
            roller.d20Result=mode=>{rolls++;return roll(mode)}
            sim.resolveAttackDamage(state,target,actor,action,roller,roundStats,attack)
            assert.equal(actor.currentHP,actor.maxHP)
            assert.equal(rolls,1,"Ожидался лишь спасбросок")
            break
        }
        case "evasion":
            for (const dc of [8,40]) {
                const fire=new CombatActionModel({type:"save",damageFormula:"20",damageType:"fire",
                    saveAbility:"dex",saveDC:dc,tags:["spell","saveHalf"]})
                sim.resolveSaveDamage(state,target,actor,fire,roller,roundStats)
                assert.equal(actor.currentHP,actor.maxHP-(dc===8?0:10))
            }
            break
        default:return
    }
    return "defense"
}

function rageCheck(ctx,action) {
    const {key,actor,sim,state,roller}=ctx
    if (key==="reckless-attack") {
        assert.ok(sim.activateRecklessAttack(state,actor,action,action.attacks[0]))
        assert.ok(actor.activeEffects.some(e=>e.kind==="reckless-attack"))
        return "attack"
    }
    if (!["rage","persistent-rage","relentless-rage"].includes(key)) return
    const rage=actor.actions.find(a=>a.srd?.key==="rage")
    const before=rage.usesRemaining
    sim.resolveEffectAction(state,actor,rage,roller)
    const active=()=>actor.activeEffects.find(e=>e.kind==="rage")
    assert.ok(active() && actor.bonusSpent)
    if (key==="rage") {
        assert.equal(rage.usesRemaining,before-1)
        assert.equal(active().damageBonus,4)
        const hit=[{amount:10,type:"slashing"}]
        assert.equal(sim.finalizeRolledTypedDamage(state,actor,hit).total,5)
    } else if (key==="persistent-rage") {
        for(let i=1;i<=10;i++){
            sim.expireActiveEffects(actor,state,roller)
            srdEvent(ctx,"end")
            assert.equal(Boolean(active()),i<10)
            state.srdTurn++
        }
    } else {
        const hp=actor.currentHP
        actor.currentHP=0
        assert.ok(sim.tryRelentlessRage(state,actor,hp,hp,roller))
        assert.equal(actor.currentHP,1)
        assert.equal(actor.relentlessRageDC,15)
    }
    return "effect"
}

export function testAttack(ctx) {
    const required=ctx.key==="empowered-strikes" ? "unarmed" : ctx.key==="pact-of-the-blade" ? "pact-weapon" : "weaponAttack"
    const action=ctx.actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action" && a.tags.includes("melee") &&
        a.tags.includes("weaponAttack") && a.tags.includes(required))
    return weaponCheck(ctx,action) ?? defense(ctx) ?? rageCheck(ctx,action)
}
