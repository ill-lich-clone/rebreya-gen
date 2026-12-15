import assert from "node:assert/strict"
import { resolveSrdAction, srdEvent } from "../scripts/srd/effects.mjs"
import { applyCondition, effect, has, save } from "../scripts/srd/core.mjs"
import { check, cuttingWords } from "../scripts/srd/checks.mjs"
import { immuneToDisease } from "../scripts/srd/restoration.mjs"
import { testAttack } from "./combat-feature-attacks.mjs"

const cast=(ctx,action)=>assert.ok(resolveSrdAction({...ctx,action,key:action.srd.key}))
function spellcasting(ctx) {
    const {key,actor,state,sim,target,ally,roller}=ctx
    const spells=actor.actions.filter(a=>a.tags.includes("spell"))
    const spell=k=>spells.find(a=>a.srd?.key===k && !a.srd.metamagic)
    const ability=actor.abilityMods
    switch(key) {
        case "spell-mastery": {
            const shield=sim.findReactionAction([actor],"shield").action
            const step=spell("misty-step")
            assert.ok(!shield.consumesSpellSlot && !step.consumesSpellSlot)
            const paid=structuredClone(actor.spellSlots)
            assert.ok(sim.tryShieldReaction(state,actor,actor.AC))
            assert.ok(!actor.reactionAvailable)
            actor.turnSpellCast={}
            assert.ok(sim.teleport(state,actor,{x:7,y:5},step))
            assert.ok(actor.bonusSpent && actor.position.x===7)
            assert.deepEqual(actor.spellSlots,paid)
            break
        }
        case "signature-spells": {
            const free=spells.filter(a=>a.spellLevel===3 && !a.consumesSpellSlot && a.costs.length)
            assert.equal(free.length,2)
            assert.notEqual(free[0].costs[0].key,free[1].costs[0].key)
            for (const a of free) {
                actor.turnSpellCast={}
                const before=actor.spellSlots[3].value
                sim.consumeAction(actor,a)
                assert.equal(actor.spellSlots[3].value,before)
                assert.ok(!sim.isActionAvailable(a,state.options,actor))
                assert.ok(spells.some(b=>b.sourceId===a.sourceId && b.consumesSpellSlot && sim.isActionAvailable(b,state.options,actor)))
            }
            break
        }
        case "mystic-arcanum": {
            const spell=spells.find(a=>a.spellLevel===7 && a.srd?.key==="finger-of-death")
            const before=structuredClone(actor.spellSlots)
            cast(ctx,spell)
            assert.ok(target.currentHP<target.maxHP)
            assert.ok(!sim.isActionAvailable(spell,state.options,actor))
            assert.deepEqual(actor.spellSlots,before)
            break
        }
        case "eldritch-spear":
        case "agonizing-blast":
        case "repelling-blast": {
            const action=spell("eldritch-blast")
            actor.pools[actor.srd.poolKeys["hurl-through-hell"]]=0
            if (key==="eldritch-spear") {
                assert.equal(action.range,300)
                target.position.x=52
                ctx.other.engaged=false
            }
            cast(ctx,action)
            assert.ok(target.currentHP<target.maxHP)
            if (key==="repelling-blast") assert.ok(target.position.x>=6)
            if (key==="agonizing-blast") assert.equal(target.maxHP-target.currentHP,4*(4+ability.cha))
            break
        }
        case "potent-cantrip":
            roller.d20=()=>20
            cast(ctx,spell("poison-spray"))
            assert.equal(target.maxHP-target.currentHP,8)
            break
        case "sculpt-spells":
        case "empowered-evocation":
        case "elemental-affinity":
        case "overchannel": {
            if (key!=="overchannel" && actor.srd.poolKeys.overchannel) {
                // No safe Overchannel left and too few HP for a repeat.
                actor.pools[actor.srd.poolKeys.overchannel]=0
                actor.currentHP=8
            }
            sim.chooseTargets=()=>[target,ally]
            cast(ctx,spell("fireball"))
            if (key==="sculpt-spells") assert.equal(ally.maxHP,ally.currentHP)
            if (key==="overchannel") assert.equal(actor.pools[actor.srd.poolKeys.overchannel],0)
            const dice=key==="overchannel"?48:16
            assert.equal(target.maxHP-target.currentHP,dice+(key==="elemental-affinity"?ability.cha:ability.int))
            break
        }
        case "sear-undead":
            target.cr=4
            target.srd.kind="undead"
            cast(ctx,actor.actions.find(a=>a.srd?.key==="channel-divinity-turn-undead"))
            assert.ok(target.dead)
            break
        case "blessed-healer":
        case "disciple-of-life":
        case "supreme-healing": {
            const heal=spell("cure-wounds") ?? spell("healing-word")
            actor.currentHP-=10
            ally.currentHP=1
            cast(ctx,heal)
            const expected=(heal.srd.key==="healing-word"?4:8)+ability.wis+3
            assert.equal(ally.currentHP,1+expected)
            assert.equal(actor.currentHP,actor.maxHP-7)
            return "healing"
        }
        default: return
    }
    return "casting"
}

function progression({actor,template,key,row,sim,roller,state,ally}) {
    const {str,dex,con,wis}=actor.abilityMods
    const bonus=actor.proficiencyBonus
    const racialSpeed=template.items.find(i=>i.type==="race").system.movement.walk
    const ability=(name,n)=>assert.equal(actor.saveBonuses[name],actor.abilityMods[name]+n)
    const capacity=(name,n)=>assert.equal(actor.pools[actor.srd.poolKeys[name]],n)
    switch(key) {
        case "unarmored-defense": assert.equal(actor.AC,10+dex+wis); break
        case "unarmored-defense-barbarian": assert.equal(actor.AC,10+dex+con); break
        case "fast-movement": assert.equal(actor.speed,racialSpeed+10); break
        case "unarmored-movement": assert.equal(actor.speed,racialSpeed+30); break
        case "primal-champion":
            assert.equal(str,7)
            assert.equal(template.system.abilities.str.value,24)
            assert.ok(template.system.abilities.con.value>20 && template.system.abilities.con.max===24)
            break
        case "draconic-resilience":
            assert.equal(actor.AC,13+dex)
            assert.equal(actor.maxHP,6+19*4+20*(1+con))
            break
        case "defense": {
            const worn=template.items.filter(i=>i.type==="equipment" && i.system.equipped)
            assert.ok(worn.some(i=>i.system.type.value==="heavy"))
            const ac=worn.reduce((sum,i)=>sum+(i.system.armor?.value||0),0)
            assert.equal(actor.AC,ac+1)
            break
        }
        case "disciplined-survivor":
            for (const id of ["str","dex","con","int","wis","cha"]) ability(id,bonus)
            break
        case "slippery-mind": ability("wis",bonus); break
        case "monks-focus": capacity(key,20); break
        case "font-of-magic": capacity(key,20); break
        case "channel-divinity": capacity(key,row.classId==="cleric"?3:1); break
        case "fiendish-resilience":
            assert.ok(actor.resistances.includes(actor.srd.choices.fiendishResilience))
            break
        case "improved-critical": assert.equal(actor.srd.criticalThreshold,19); break
        case "superior-critical": assert.equal(actor.srd.criticalThreshold,18); break
        case "extra-attack": assert.equal(actor.actions.find(a=>a.type==="attack").attacks.length,row.classId==="fighter"?4:2); break
        case "divine-health": assert.ok(immuneToDisease(actor) && !immuneToDisease(ally)); break
        case "natures-ward":
        case "purity-of-body":
            assert.ok(actor.immunities.includes("poison") && actor.conditionImmunities.includes("poisoned"))
            assert.ok(immuneToDisease(actor))
            break
        case "aura-of-protection":
            assert.equal(sim.rollActiveSaveBonus(state,ally,"dex",roller).total,actor.abilityMods.cha)
            ally.position.x=10
            assert.equal(sim.rollActiveSaveBonus(state,ally,"dex",roller).total,0)
            break
        default:return
    }
    return "progression"
}
function testsOfSkill(ctx) {
    const {actor,key,roller,target,state,sim,ally}=ctx
    const mode={}
    const resource=k=>actor.srd.poolKeys[k]
    const start=()=>srdEvent(ctx,"start")
    const before=actor.currentHP
    const source={id:"control",srd:{key:"fear"},tags:["spell"]}
    const opponent={...ctx,actor:target,action:source}
    switch (key) {
        case "jack-of-all-trades":
        case "remarkable-athlete":
            assert.equal(check(ctx,actor,"dex",1),7+actor.abilityMods.dex+3)
            assert.equal(actor.initiativeBonus,actor.abilityMods.dex+3)
            break
        case "indomitable-might": assert.equal(check(ctx,actor,"str",20),24); break
        case "reliable-talent":
            assert.equal(check(ctx,actor,"dex",1,{skill:"acr"}),10+actor.srd.skills.acr.total)
            break
        case "dark-ones-own-luck":
        case "peerless-skill":
        case "stroke-of-luck": {
            const id=resource(key==="peerless-skill"?"bardic-inspiration":key)
            const n=actor.pools[id]
            const needed=9+actor.abilityMods.int+(key==="peerless-skill"?3:0)
            assert.ok(check(ctx,actor,"int",needed)>=needed)
            assert.equal(actor.pools[id],n-1)
            break
        }
        case "cutting-words":
            assert.ok(cuttingWords(opponent,ally,1)>0)
            assert.equal(actor.reactionAvailable,false)
            assert.equal(cuttingWords(opponent,ally,1),0)
            break
        case "indomitable": {
            const rolls=[1,19]
            roller.d20=()=>rolls.shift()
            assert.ok(save(opponent,actor,"wis",15))
            assert.equal(actor.pools[resource(key)],2)
            break
        }
        case "steel-will":
        case "danger-sense":
            srdEvent(ctx,"saveMode",{mode,ability:key==="steel-will"?"wis":"dex",action:source,caster:target})
            assert.ok(mode.advantage)
            break
        case "survivor":
            actor.currentHP=Math.floor(before/2)
            start()
            assert.equal(actor.currentHP,Math.floor(before/2)+5+actor.abilityMods.con)
            break
        case "perfect-focus":
        case "superior-inspiration": {
            const k=resource(key==="perfect-focus"?"monks-focus":"bardic-inspiration")
            actor.pools[k]=0
            start()
            assert.equal(actor.pools[k],key==="perfect-focus"?4:1)
            break
        }
        case "action-surge":
            start()
            assert.equal(actor.actionSlotsRemaining,2)
            assert.equal(actor.pools[resource(key)],1)
            break
        case "aura-of-courage":
        case "aura-of-devotion": {
            const id=key==="aura-of-devotion"?"charmed":"frightened"
            assert.ok(!applyCondition(opponent,ally,id))
            ally.position.x=10
            assert.ok(applyCondition(opponent,ally,id))
            break
        }
        case "purity-of-spirit": {
            const action=target.actions[0]
            const attackMode=()=>{
                const mode={}
                srdEvent(opponent,"attackMode",{target:actor,action,attackPart:action.attacks[0],mode})
                return mode
            }
            target.srd.kind="undead"
            assert.ok(attackMode().disadvantage)
            target.srd.kind="humanoid"
            assert.ok(!attackMode().disadvantage)
            break
        }
        case "mindless-rage":
            assert.ok(applyCondition(opponent,actor,"frightened"))
            actor.activeEffects.push({kind:"rage"})
            assert.ok(!has(actor,"frightened") && !applyCondition(opponent,actor,"charmed"))
            break
        case "feral-instinct": {
            const rolls=[3,17]
            roller.die=()=>rolls.shift() ?? 6
            sim.rollInitiative(state,roller)
            assert.equal(actor.initiative,actor.initiativeBonus+17)
            break
        }
        case "thiefs-reflexes":
            assert.equal(sim.getTurnOrder(state,true).filter(c=>c===actor).length,2)
            state.round=2
            assert.equal(sim.getTurnOrder(state,true).filter(c=>c===actor).length,1)
            break
        case "cunning-action":
        case "step-of-the-wind":
            assert.ok(sim.bonusMovement(actor,true) && actor.disengaged && actor.bonusSpent)
            if (key==="step-of-the-wind") assert.equal(actor.pools[resource("monks-focus")],19)
            break
        case "fast-hands": {
            const kit=actor.actions.find(a=>a.srd?.key==="healers-kit" && a.actionSlot==="bonus")
            const main=actor.actions.find(a=>a.srd?.key==="healers-kit" && a.actionSlot==="action")
            assert.ok(kit && main && kit.costs[0].key===main.costs[0].key)
            Object.assign(ally,{lifeState:"unstable",currentHP:0,deathFailures:2})
            cast(ctx,kit)
            assert.ok(actor.bonusSpent && actor.actionSlotsRemaining===1)
            assert.ok(ally.lifeState==="stable" && !ally.currentHP && !ally.deathFailures)
            assert.ok(!sim.isActionAvailable(main,state.options,actor))
            break
        }
        default:return
    }
    return "check"
}

export function tryPassive(ctx) {
    return spellcasting(ctx) ?? progression(ctx) ?? testsOfSkill(ctx) ?? testAttack(ctx)
}
