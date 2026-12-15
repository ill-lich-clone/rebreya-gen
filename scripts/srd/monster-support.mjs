import {markCompulsion} from "./compulsion.mjs"
import {checkFlight} from "./flight.mjs"
import {getArmorClass} from "./armor.mjs"
import {active,canReact,takeReaction,heal,attach,canHear,canSee,canSpeakCommand,effect,has,nearby,save} from "./core.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"

export function understands(speaker,listener) {
    if (speaker===listener) return true
    const a=speaker.srd,b=listener.srd
    if(a?.origins?.rules["sea-talk"] && b?.swim>0 || b?.origins?.rules["sea-talk"] && a?.swim>0)return true
    if (a?.languages && !a.languages.length && !a.otherLanguages ||
        b?.languages && !b.languages.length && !b.otherLanguages) return false
    return !a?.languages || !b?.languages || a.otherLanguages || b.otherLanguages ||
        a.features?.["tongue-of-the-sun-and-moon"] || b.features?.["tongue-of-the-sun-and-moon"] ||
        a.languages.some(l=>b.languages.includes(l) || l==="all") || b.languages.includes("all")
}

function hearOrder(ctx,leader,t) {
    if (t.team!==leader.team || t.dead || t.engaged===false || t.srdIsolated || leader.srdIsolated ||
        t.srdBanished || !active(ctx,leader) || !canSpeakCommand(leader) || !understands(leader,t) ||
        ctx.sim.distance(ctx.state,leader,t)>30 || !canHear(ctx,t,leader,30)) return false
    return leader===t ? !has(leader,"blinded") : canSee(ctx,leader,t)
}

export function leadership(ctx,bonus) {
    const {state,actor,roller}=ctx
    for (const knight of state.srdLeaders) {
        if (!hearOrder(ctx,knight,actor)) continue
        const amount=roller.die(4)
        bonus.total+=amount
        bonus.label+=" + "+amount+" [1d4]"
        return
    }
}

export function eminenceSlot(actor,action) {
    for (let level=1;level<=3;level++) if (action.srd.eminence[level] && actor.spellSlots?.[level]?.value>0) return level
    return 0
}

export function supportTargets(ctx) {
    const {sim,state,actor,action}=ctx
    const key=action.srd.key
    if (effect(actor,key) || !active(ctx,actor) || action.srd.magical && antimagicAt(state,actor)) return []
    if (key==="clay-haste") {
        const slam=actor.actions.find(a=>a.sourceId===action.srd.slam && a.actionSlot==="action" && a.type==="attack")
        return slam && !actor.bonusSpent && !actor.srdSlowed && sim.isActionAvailable(slam,state.options,actor) &&
            sim.canActionAffectAnyTarget(state,actor,slam) && state.combatants.some(t=>t.team!==actor.team &&
                t.team!=="neutral" && !t.dead && t.currentHP>0 && sim.canTarget(state,actor,t,slam)) ? [actor] : []
    }
    if (key==="stone-golem-slow") return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" &&
        !t.dead && t.currentHP>0 && !t.srdSlowed && sim.canTarget(state,actor,t,action) &&
        canSee(ctx,actor,t) && !antimagicAt(state,t))
    if (key==="leadership") return state.combatants.some(t=>hearOrder(ctx,actor,t)) ? [actor] : []
    if (key==="divine-eminence") {
        if (actor.bonusSpent || actor.srdSlowed || actor.actionSlotsRemaining===0 || actor.turnActionSpent && !actor.actionSlotsRemaining ||
            !eminenceSlot(actor,action)) return []
        const weapon=actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action" &&
            a.tags.includes("mwak") && sim.isActionAvailable(a,state.options,actor))
        if (!weapon || !state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && !t.dead &&
            t.currentHP>0 && !t.immunities.includes("radiant") && sim.canTarget(state,actor,t,weapon))) return []
        return [actor]
    }
    return []
}

export function supportScore(ctx,targets,rule) {
    if (!targets.length) return 0
    const {actor,state,action}=ctx
    if (action.srd.key==="stone-golem-slow") return rule.score*targets.length
    if (action.srd.key==="leadership") {
        let fresh=0
        for (const t of state.combatants) {
            if (!hearOrder(ctx,actor,t) || state.srdLeaders && [...state.srdLeaders].some(v=>hearOrder(ctx,v,t))) continue
            ++fresh
        }
        return fresh>1 ? rule.score : 0
    }
    return rule.score
}

export function castSupport(ctx,targets) {
    const {state,actor,key,action,slot}=ctx
    if (key==="stone-golem-slow") {
        for (const t of targets) if (!save(ctx,t,"wis")) {
            markCompulsion(attach(ctx,t,{expireOnTarget:true,remaining:10}))
            if (t.flying) checkFlight(ctx,t)
        }
    }
    if (key==="clay-haste") {
        const base=actor.actions.find(a=>a.sourceId===action.srd.slam && a.actionSlot==="action")
        if (!base) return
        const bonus=base.clone()
        bonus.actionSlot="bonus"
        bonus.id+=":haste"
        bonus.tags=[...bonus.tags,"speedAttack"]
        actor.actions.push(bonus)
        attach(ctx,actor,{activeEffect:{acBonus:2},remaining:1,expireEnd:true,onDetach(){
            const i=actor.actions.indexOf(bonus)
            if (i!==-1) actor.actions.splice(i,1)
        }})
    }
    if (key==="leadership") {
        const leaders=state.srdLeaders??=new Set()
        leaders.add(actor)
        attach(ctx,actor,{remaining:10,onDetach:()=>leaders.delete(actor)})
    }
    if (key==="divine-eminence") {
        const entry=attach(ctx,actor,{formula:action.srd.eminence[slot],remaining:1,expireEnd:true})
        entry.createdTurn=-1
    }
}

export function absorbHit(ctx,target,action,damage,parts) {
    if (!ctx.state.options.useResistances || target.dead || target.currentHP<=0) return
    const type=target.srd.monster.absorb
    const amount=parts?.length ? parts.reduce((n,p)=>n+(p.type===type?p.amount:0),0) :
        action.damageType===type ? damage : 0
    if (amount>0) heal({...ctx,actor:target},target,amount)
}

export function scareWithFire(ctx,target,action,parts) {
    if (parts?.length ? !parts.some(p=>p.type==="fire" && p.adjusted>0) : action.damageType!=="fire") return
    attach({...ctx,actor:target,action},target,{key:"fire-aversion",expireEnd:true,remaining:1})
}

const connected=(ctx,t,guard)=>guard.team===t.team && !guard.dead && guard.currentHP>0 && !guard.srdIsolated &&
    !guard.srdBanished && guard.engaged!==false && !t.srdIsolated && ethereal(t)===ethereal(guard) &&
    !antimagicAt(ctx.state,t) && !antimagicAt(ctx.state,guard)

export function boundGuardian(ctx,t) {
    return t.srdGuardians?.find(g=>g.srd?.monster?.guardianBond && connected(ctx,t,g) &&
        ctx.sim.distance(ctx.state,t,g)<=60)
}

export function guardianShield(ctx,{target,cover,attackTotal,automatic,d20}) {
    if (automatic || d20===20) return false
    const ac=getArmorClass(target,cover)
    if (attackTotal<ac || attackTotal>=getArmorClass(target,(cover??0)+2)) return false
    const {sim,state}=ctx
    for(const guard of target.srdGuardians) {
        if (!canReact(guard) || !active(ctx,guard) || !connected(ctx,target,guard) || !nearby(ctx,guard,target,5)) continue
        const card=guard.actions.find(a=>a.srd?.key==="guardian-shield")
        if (!card || !sim.isActionAvailable(card,state.options,guard) || !takeReaction(guard)) continue
        sim.consumeAction(guard,card)
        sim.emit(state,"action",guard,{targetId:target.id,actionId:card.id,name:card.name})
        sim.log(state,guard.name+" — "+card.name+" · +2 к КД "+target.name+" против этой атаки")
        return true
    }
    return false
}
