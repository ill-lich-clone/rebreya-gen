import {active,canReact,canSee,nearby,push,sizeRank} from "../srd/core.mjs"
import {grappleContest} from "../srd/checks.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {body,hitsBody} from "../scene/geometry.mjs"
import {bindChain,weaponDamage} from "./mastery.mjs"
import {self} from "./active-common.mjs"

const chain=a=>a.srd?.meleeStyle?.chain && a.actionSlot==="action" && a.type==="attack" && !a.disabled
function fold(a,weapon){
    const keep=[]
    for(const part of [weapon,...weapon.attacks]){
        const {range,reach,tags,damageFormula,damageParts}=part
        keep.push({part,original:{range,reach,tags,damageFormula,damageParts}})
        part.reach=part.range=Math.max(5,(reach||10)-5)
        part.tags=[...tags.filter(t=>!["light","lgt","reach"].includes(t)),"heavy"]
        part.damageFormula=damageFormula.replace(/\b1?d8\b/gi,"2d4")
        part.damageParts=damageParts.map((d,i)=>i?d:{...d,formula:d.formula.replace(/\b1?d8\b/i,"2d4")})
    }
    a.foldedChain={keep,weapon}
}
function unfold(a){
    for(const {part,original} of a.foldedChain.keep)Object.assign(part,original)
    delete a.foldedChain
}

export const reachPowers={chain:{
    variants:()=>["bonus","attack"],
    data:(a,r,v)=>a.actions.some(chain)?{name:"Сложить цепь",actionSlot:v==="bonus"?"bonus":"action"}:null,
    targets:self,
    allowed:({actor:a,action})=>!a.foldedChain && !a.chainHold && (action.actionSlot==="bonus" || a.bonusSpent) &&
        a.actions.some(w=>chain(w) && !a.srdDropped?.has(w.sourceId)),
    score:({actor:a,state,sim,action})=>{
        if(!canReact(a))return 0
        const close=state.combatants.some(t=>t.team!==a.team && t.engaged!==false && !t.hidden &&
            !t.dead && t.currentHP>0 && sim.distance(state,a,t)<=10)
        return close?(action.actionSlot==="bonus"?1:0):5
    },
    run(ctx){
        const {actor:a,action,sim}=ctx
        const w=a.actions.find(x=>chain(x) && !a.srdDropped?.has(x.sourceId))
        if(!w)return
        fold(a,w)
        if(action.actionSlot==="action")sim.finishAttackAction(ctx)
    }
}}

export function readyChain(ctx){
    const {actor:a,action,state,sim}=ctx,folded=a.foldedChain
    if(!folded || action!==folded.weapon)return
    const t=sim.chooseMovementTarget(state,a,action)
    if(t && sim.distance(state,a,t)>action.reach)unfold(a)
}

export function catchChain(ctx,holder,previous){
    const {actor:t,state,sim,roller,roundStats}=ctx
    if(holder.chainHold || !previous || t.chainTether || !canReact(holder) || !active(ctx,holder) ||
        sim.distance(state,holder,{position:previous,size:t.size})<=10 || !nearby(ctx,holder,t,10) ||
        !canSee(ctx,holder,t))return false
    const {weapon}=holder.foldedChain
    if(!holder.actions.includes(weapon) || !sim.isActionAvailable(weapon,state.options,holder))return false
    const proxy={...weapon,reach:10,attacks:[{...weapon.attacks[0],reach:10}]}
    if(!sim.canTarget(state,holder,t,proxy) || !sim.consumeAttackReaction(holder,weapon,"Захват цепью"))return false
    const hit=sim.resolveAttackDamage(state,holder,t,weapon,roller,roundStats,{...weapon.attacks[0],reach:10,opportunity:true})
    if(hit && holder.foldedChain){
        unfold(holder)
        if(!t.dead && t.currentHP>0 && active(ctx,holder) && nearby(ctx,holder,t,weapon.reach)){
            bindChain({...ctx,actor:holder,action:weapon},t,weapon.reach,true)
            holder.chainHold.bindsHands=true
        }
    }
    return true
}

// The extra line roll covers intervening spaces. The primary creature has
// already received its own attack and any single-target riders.
export function extendedHit(ctx,t,part,hit){
    const {actor:a,state,sim,roller,action}=ctx
    if(!a.position || !t.position || !active(ctx,a) || !part.damageParts[0])return
    const reach=part.reach||5
    const grid=state.world?.grid??{type:1,feet:5},from=body(grid,a),to=body(grid,t)
    from.w=from.h=2.5/grid.feet
    let others=false
    const line=[]
    for(const x of state.combatants){
        if(x===a || x===t || x.dead || x.srdIsolated || !x.position || !nearby(ctx,a,x,reach) ||
            state.world && !state.world.lineOfEffect(a,x))continue
        others=true
        if(!hitsBody(from,to,body(grid,x)))continue
        if(x.team===a.team || x.team==="neutral")return
        line.push(x)
    }
    if(!others && hit && !t.dead && sizeRank(t)<=sizeRank(a)+1 && grappleContest(ctx,a,t)){
        const gap=sim.distance(state,a,t)
        if(gap>5)push(ctx,t,gap-5,{vector:{x:from.x-to.x,y:from.y-to.y}})
        else push(ctx,t,5)
        return
    }
    if(!line.length)return
    const roll=roller.die(20)
    if(roll===1)return
    const base=part.damageParts[0]
    let amount
    for(const x of line){
        if(roll!==20 && roll+part.attackBonus<getArmorClass(x))continue
        amount??=roller.roll(base.formula,{critical:roll===20 && state.options.useCriticalHits})
        sim.emit(state,"origin",a,{targetId:x.id,name:"Массивная атака"})
        weaponDamage(ctx,x,amount,base.type)
    }
}
