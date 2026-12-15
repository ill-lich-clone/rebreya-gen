import {weaponDamage} from "./mastery.mjs"
import {has,mod,save,sizeRank} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {overlaps} from "../srd/elemental-body.mjs"
import {travelStep,withinTurn} from "../combat/scene-combat.mjs"
import {style} from "./arms.mjs"
import {hostile} from "./active-common.mjs"
import {weaponDie} from "./weapon-gifts.mjs"

export function returnAxes(actor){
    for(const [key,count] of actor.returningAxes)actor.pools[key]+=count
    delete actor.returningAxes
}
export function axePressure(ctx,t,margin){
    const {actor,action}=ctx
    if(action.srd?.mastery!=="axe" || !style(actor,"axe","press") || sizeRank(t)>sizeRank(actor)+1 ||
        margin< -4 || margin>=0)return 0
    if(t.speed && !has(t,"restrained") && !has(t,"grappled") && !has(t,"stunned"))return 0
    return ctx.roller.die(4)
}
export function wideHit(ctx,t,part,total,d20,threshold){
    const {actor,state,action,roller,sim}=ctx
    if(state.turn?.actor!==actor || d20===1 || part.opportunity || !style(actor,"axe","wide"))return
    const reach=part.reach||action.reach||5
    const foe=state.combatants.find(u=>u!==t && hostile(ctx,u,reach))
    if(!foe || d20<threshold && total<getArmorClass(foe))return
    const full=!actor.bonusSpent && !actor.srdSlowed && !actor.originDazed
    if(full)actor.bonusSpent=true
    const die=weaponDie(part)
    if(!die)return
    const formula=full?part.damageParts[0].formula:"1d"+die
    const amount=roller.roll(formula,{critical:state.options.useCriticalHits && d20>=threshold && !foe.srd?.stopCritical})
    sim.emit(state,"origin",actor,{targetId:foe.id,name:"Широкий удар"})
    weaponDamage(ctx,foe,amount,part.damageParts[0].type)
}

const melee=a=>a.srd?.mastery==="axe" && a.actionSlot==="action" && a.tags.includes("mwak") &&
    !a.tags.includes("ranged") && !a.disabled
function route(ctx){
    const {sim,state,actor:a}=ctx,{world,combatants}=state
    const weapon=a.actions.find(w=>melee(w) && sim.isActionAvailable(w,state.options,a))
    if(!weapon || !world || world.grid.type!==1 || a.flying || a.srd.carriesShield ||
        a.srdHold || a.chainHold || a.srdClimbing || !sim.canTravel(state,a))return
    const {x,y}=a.position,movement=sim.lightMovement(state,a)
    const limit=Math.floor(movement.left(a.position)/world.grid.feet)
    if(limit<2)return
    let best
    const tried=new Set()
    for(const foe of combatants){
        if(!hostile(ctx,foe,world.grid.feet))continue
        const dx=Math.sign(foe.position.x-x),dy=Math.sign(foe.position.y-y)
        if(!dx && !dy || tried.has(3*dy+dx))continue
        tried.add(3*dy+dx)
        const test=Object.create(a)
        test.cuttingThrough=true
        for(let n=2;n<=Math.min(limit,combatants.length+1);n++){
            const position={...a.position,x:x+dx*n,y:y+dy*n}
            if(!world.canPlace(a,position,combatants))continue
            const goal={position,size:a.size}
            const path=world.path(test,goal,0,combatants,null,null,p=>
                Math.abs((p.x-p.w-x)*dy-(p.y-p.h-y)*dx)>.01)
            if(path.length!==n || path.some(p=>p.doorId || p.teleport || p.jump || p.climb) ||
                !withinTurn(path,{...movement,between:true},a))break
            const count=path.filter(p=>p.passageCost && combatants.some(t=>t.team===foe.team && overlaps(state,a,t,p))).length
            if(count && (!best || count>best.count))best={foe,count,path,weapon}
            break
        }
    }
    return best
}
const cleave={
    data:(actor,r)=>r.mode==="cleave"?{name:"Прорубание",range:5}:null,
    targets(ctx){
        const plan=ctx.cleave=route(ctx)
        return plan?[plan.foe]:[]
    },
    score:ctx=>ctx.cleave.count*3,
    run(ctx){
        const {actor,sim,state,roller,roundStats}=ctx
        const {path,weapon}=ctx.cleave
        const seen=new Set(),movement=sim.lightMovement(state,actor)
        actor.cuttingThrough=actor.originDashed=true
        try{
            for(const step of path){
                if(!travelStep(sim,state,actor,step,roller,roundStats,movement.left,null,true))break
                for(const t of state.combatants){
                    if(t.team===actor.team || t.team==="neutral" || seen.has(t) || !overlaps(state,actor,t))continue
                    seen.add(t)
                    const attack=weapon.attacks[0]
                    if(!save(ctx,t,"dex",actor.srd.spellDC||8+actor.proficiencyBonus+mod(actor,"str"),{ignoreCover:true}))
                        weaponDamage({...ctx,action:weapon},t,roller.die(weaponDie(attack)),attack.damageParts[0].type)
                }
            }
        }finally{delete actor.cuttingThrough}
    }
}
export const axePowers={"axe-master":cleave}
