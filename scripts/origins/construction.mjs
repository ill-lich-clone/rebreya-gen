import {attach,canSee} from "../srd/core.mjs"
import {ground} from "../srd/flight.mjs"
import {rings,fitsLevel,shapePlacement} from "../srd/summon-placement.mjs"
import {validWeapon,strikeObject,damageProp} from "../srd/structures.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {enemies,self} from "./active-common.mjs"

const grid5={feet:5,type:1}
const distance=(ctx,a,b)=>ctx.sim.distance(ctx.state,a,b)

export function attackConstruction(ctx){
    const {actor,state,sim}=ctx
    if(!sim.canAct(actor))return false
    let best
    for(const obj of state.constructions){
        if(obj.team===actor.team || obj.srdBanished || !canSee(ctx,actor,obj))continue
        const cover=state.world?.cover(actor,obj)??0
        if(!Number.isFinite(cover))continue
        const d=distance(ctx,actor,obj)
        for(const action of actor.actions){
            if(d>(action.range||5) || !validWeapon(ctx,action))continue
            const score=action.averageDamage/(obj.AC+cover)
            if(!best || score>best.score)best={score,action,obj,d,cover}
        }
    }
    if(!best)return false
    const {action,obj,d,cover}=best
    return strikeObject(ctx,action,{position:obj.position,size:obj.size,distance:d,cover},obj,
        parts=>damageProp(ctx,obj,parts))
}

function plan(ctx){
    const {actor:a,state,action}=ctx
    if(!a.position || ethereal(a))return
    const targets=enemies(ctx,true)
    if(!targets.length)return
    const foe=targets.reduce((t,u)=>distance(ctx,a,u)<distance(ctx,a,t)?u:t)
    const grid=state.world?.grid??grid5,len=5/grid.feet
    const floor=ground(state,a)
    const base={position:{...a.position,elevation:floor},size:{width:len,height:len},depth:len}
    const clear=shapePlacement(state,base,state.world?state.combatants:state.combatants.concat(state.srdObjects??[]))
    const radius=Math.ceil(action.range/grid.feet+Math.max(a.size.width,a.size.height)-1)
    const choices=[]
    for(const p of rings(grid,base.position,radius)){
        const t={...base,position:p}
        if(distance(ctx,a,t)>action.range+.001 || !fitsLevel(state,t,p) || !clear(p) ||
            state.world && !state.world.lineOfEffect(a,t))continue
        const offAxis=Math.abs((p.x-a.position.x)*(foe.position.y-a.position.y)-(p.y-a.position.y)*(foe.position.x-a.position.x))
        choices.push({p,score:distance(ctx,t,foe)+Math.min(1,offAxis/10)})
    }
    return choices.sort((x,y)=>x.score-y.score).map(o=>o.p)
}

function deploy(ctx,position){
    const {state,actor,action,sim}=ctx
    const hp=5*actor.proficiencyBonus,len=5/(state.world?.grid.feet??5)
    const obj={position,owner:actor.id,team:actor.team,name:action.name,size:{width:len,height:len},depth:len,
        AC:10,hp,maxHP:hp,threshold:2}
    const entry=attach(ctx,obj,{key:"field-construction",remaining:10,onDetach({state,sim}){
        state.constructions.delete(obj)
        state.world?.setConstructions(state.constructions)
        if(state.srdObjects.includes(obj))state.srdObjects=state.srdObjects.filter(o=>o!==obj)
        sim.emit(state,"objectRemoved",actor,{id:obj.id})
    }})
    obj.id=entry.id
    ;(state.srdObjects??=[]).push(obj)
    ;(state.constructions??=new Set()).add(obj)
    state.world?.setConstructions(state.constructions)
    sim.emit(state,"objectPlaced",actor,{id:obj.id,name:obj.name,hp,position:{...position}})
    return obj
}
const barricade={
    data:()=>({name:"Баррикада",actionSlot:"bonus",range:5}),
    targets(ctx){
        const {actor,sim}=ctx
        const full=sim.fullMovement(actor)
        if(!full || sim.availableMovement(actor)<full/2)return []
        ctx.site=plan(ctx)?.[0]
        return ctx.site?self(ctx):[]
    },
    score:({state})=>state.world?6:0,
    run(ctx){
        const {actor,sim}=ctx
        actor.movementSpent=(actor.movementSpent??0)+sim.fullMovement(actor)/2
        deploy(ctx,ctx.site)
    }
}
export const builders={barricade}
