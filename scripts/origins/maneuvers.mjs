import {share} from "./rounding.mjs"
import {active,attach,detach,isWeapon,kind,mod,nearby} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {self} from "./active-common.mjs"

const natural=a=>a.srd?.originKey==="natural-attack" || a.tags?.some(k=>["unarmed","natural","improvised"].includes(k))
const frenzy={
    variants:()=>["bonus","attack"],
    data:(_a,_r,v)=>({name:"Буйство",actionSlot:v==="bonus"?"bonus":"action",targetMode:"self"}),
    targets:self,
    allowed:({actor})=>!actor.brawling && actor.actions.some(a=>a.type==="attack" && natural(a)),
    score:({action})=>action.actionSlot==="bonus"?5:2,
    run(ctx){
        const {actor}=ctx
        actor.brawling=attach(ctx,actor,{key:"wild-brawler",remaining:10,onDetach(){delete actor.brawling}})
        if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
    }
}
export const combatTricks={"wild-brawler":frenzy}
export function brawlBoundary(ctx,t,grant=false){
    if(!active(ctx,t))detach(ctx,t.brawling)
    else if(grant)offerTemporaryHP(t,Math.max(0,mod(t,"con")))
}
export function wildStrike(a,action,part){
    if(!natural(action) && !natural(part))return
    const pb=a.proficiencyBonus
    return {name:"Буйство",attackPenalty:-pb,damageBonus:pb+share(a,pb)}
}

const lacksLegs=/^(?:.*-)?(?:snake|serpent|worm|shark|eel|fish|octopus|specter|wraith|ghost|will-o-wisp|naga|beholder|slug|water-elemental|air-elemental|fire-elemental)$/
export function canCut(t,action,p){
    if(t.tendonWound || t.currentHP<=0 || t.flying || !(t.speed>0) || t.srd?.monster?.swarm ||
        t.srd?.monster?.incorporeal || kind(t)==="ooze" || lacksLegs.test(t.srd?.identifier||""))return false
    return !action.srd?.untrained && (isWeapon(action) || isWeapon(p)) &&
        ["slashing","piercing"].includes(p.damageType || action.damageType)
}
export function tendonHit(ctx,t){
    if(t.dead || t.currentHP<=0 || t.tendonWound)return
    const wounds=ctx.state.tendonWounds??=new Set()
    wounds.add(t)
    t.tendonWound=attach(ctx,t,{key:"origin-tendon",remaining:14400,expireOnTarget:true,
        onDetach(){wounds.delete(t);delete t.tendonWound}})
}
// Use first aid only when closing the distance would otherwise cost the turn.
export function treatWound(ctx){
    const {actor:a,state,sim}=ctx
    let t=a.tendonWound?a:null
    if(!t && a.srd?.skills?.med?.proficient)
        for(const ally of state.tendonWounds)
            if(ally.team===a.team && active(ctx,ally) && nearby(ctx,a,ally,5)){t=ally;break}
    if(!t || !active(ctx,a) || a.actions.some(w=>w.actionSlot==="action" && (w.type==="attack" || w.tags?.includes("spell")) &&
        sim.isActionAvailable(w,state.options,a) && sim.canActionAffectAnyTarget(state,a,w)))return
    const e=t.tendonWound
    if(check(ctx,a,"wis",15,{skill:"med"})>=15)detach(ctx,e)
    sim.emit(state,"origin",a,{name:"Медицина · Разрез сухожилия",targetId:t.id,success:!!e.removed})
    return e
}
