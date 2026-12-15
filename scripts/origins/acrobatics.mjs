import {active,attach,canReact,damage,detach,has,nearby,save,takeReaction} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {resolveDetect,searchLead} from "../srd/monster-detection.mjs"
import {originRule} from "./rules.mjs"
import {self} from "./active-common.mjs"

const acrobat={
    data:()=>({name:"Акробат",actionSlot:"bonus",targetMode:"self"}),
    allowed:({actor,state,sim})=>!!state.world?.supportsJumps && !actor.acrobatStride &&
        !actor.flying && sim.availableMovement(actor)>0,
    targets:self,
    score:({actor,state,sim})=>state.combatants.some(t=>t.team!==actor.team && t.engaged && !t.dead &&
        t.position && !t.hidden && sim.distance(state,actor,t)>5)?3:0,
    run(ctx,_,r){
        if(check(ctx,ctx.actor,"dex",r.dc,{skill:"acr"})>=r.dc)ctx.actor.acrobatStride=true
    }
}
const search={
    data:()=>({name:"Смекалистость · Поиск",actionSlot:"bonus",targetMode:"self"}),
    targets:({state,actor})=>searchLead(state,actor)?[actor]:[],
    score:()=>7,
    run(ctx){resolveDetect(ctx,searchLead(ctx.state,ctx.actor),true)}
}
export const agilityPowers={acrobat,"quick-search":search}

function nextTest(ctx,t,key){
    t[key]=attach(ctx,t,{key,remaining:1,expireEnd:true,onDetach(){delete t[key]}})
}
export function testAdjustment(ctx,t,abilityCheck=false){
    let n=0
    if(t.originSwipe){detach(ctx,t.originSwipe);n-=2}
    if(t.originTwist && abilityCheck){detach(ctx,t.originTwist);n+=2}
    return n
}
function breakdance(ctx,source){
    const {actor,roller,sim,state}=ctx
    const adjacent=state.combatants.filter(t=>t!==actor && t.engaged!==false && !t.dead && !t.srdIsolated &&
        t.currentHP>0 && nearby(ctx,t,actor,5))
    const foes=adjacent.filter(t=>t.team!==actor.team && t.team!=="neutral")
    const dc=12+actor.proficiencyBonus
    if(foes.length && actor.currentHP*3<=actor.maxHP && sim.fullMovement(actor)>=5 &&
        sim.reactionRetreat({...ctx,actor:foes[0]},actor,5,true))return
    if(foes.length && foes.length===adjacent.length){
        const amount=roller.die(6)
        for(const t of foes)if(!save(ctx,t,"dex",dc))damage(ctx,t,amount,"bludgeoning")
    }else if(source && source.team!==actor.team && active(ctx,source)){
        if(!save(ctx,source,"wis",dc))nextTest(ctx,source,"originSwipe")
    }else nextTest(ctx,actor,"originTwist")
}
export function recoverBalance(ctx,t){
    if(!active(ctx,t) || !canReact(t))return false
    const {actor:source,sim,state}=ctx
    const flight=t.flying && originRule(t,"recover-flight"),footwork=originRule(t,"acrobat")
    const glide=flight && sim.fullMovement(t)>0
    if(!glide && !footwork || !takeReaction(t))return false
    const action={id:"origin-balance",name:glide?"Остановить падение":"Работа ног",tags:[],srd:{key:"origin-balance"}}
    const turn={...ctx,actor:t,action,concentrationId:null}
    sim.emit(state,"origin",t,{name:action.name})
    if(glide){
        attach(turn,t,{key:"origin-glide",remaining:1,expireEnd:true,armorChange:flight.ac})
        return true
    }
    if(check(turn,t,"dex",footwork.dc,{skill:"acr"})<footwork.dc)return false
    breakdance(turn,source)
    return true
}
