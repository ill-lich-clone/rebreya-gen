import {originRule,expend} from "./rules.mjs"
import {objectRoute} from "../srd/controlled-object.mjs"
import {body,hitsBody} from "../scene/geometry.mjs"
import {attach,canSee,mod,canSpeakCommand} from "../srd/core.mjs"
import {ground} from "../srd/flight.mjs"
import {rings,fitsLevel,shapePlacement} from "../srd/summon-placement.mjs"
import {validWeapon,strikeObject,damageProp} from "../srd/structures.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {enemies,self,signed,maxStrikes} from "./active-common.mjs"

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

function plan(ctx,aerial=false,size=1){
    const {actor:a,state,action}=ctx
    if(!a.position || ethereal(a))return
    const targets=enemies(ctx,true)
    if(!targets.length)return
    const foe=targets.reduce((t,u)=>distance(ctx,a,u)<distance(ctx,a,t)?u:t)
    const grid=state.world?.grid??grid5,len=5/grid.feet
    const floor=ground(state,a)+(aerial?10:0)
    const base={position:{...a.position,elevation:floor},size:{width:len,height:len},depth:len}
    const clear=shapePlacement(state,base,state.world?state.combatants:state.combatants.concat(state.srdObjects??[]))
    const radius=Math.ceil(action.range/grid.feet+Math.max(a.size.width,a.size.height)-1)
    const choices=[]
    for(const p of rings(grid,base.position,radius)){
        const t={...base,position:p}
        const at=aerial?{...t,position:{...p,elevation:ground(state,a)}}:t
        if(distance(ctx,a,at)>action.range+.001 || !fitsLevel(state,t,p) || !clear(p) ||
            state.world && !state.world.lineOfEffect(a,t))continue
        const offAxis=Math.abs((p.x-a.position.x)*(foe.position.y-a.position.y)-(p.y-a.position.y)*(foe.position.x-a.position.x))
        choices.push({p,score:distance(ctx,t,foe)+Math.min(1,offAxis/10)})
    }
    // All positions are chosen together. A Medium device can occupy several
    // cells, including on grids where two neighbouring hexes overlap it.
    const occupied=[],result=[]
    for(const {p} of choices.sort((x,y)=>x.score-y.score)){
        const shape=body(grid,base,p)
        if(occupied.some(other=>hitsBody(shape,shape,other)))continue
        result.push(p)
        if(result.length===size)break
        occupied.push(shape)
    }
    return result
}

function deploy(ctx,position,range){
    const {state,actor,action,sim}=ctx
    const hp=5*actor.proficiencyBonus,len=5/(state.world?.grid.feet??5)
    const obj={position,owner:actor.id,team:actor.team,name:action.name,size:{width:len,height:len},depth:len,
        AC:range?actor.srd.intelligence??10+mod(actor,"int")*2:10,hp,maxHP:hp,threshold:2}
    const entry=attach(ctx,obj,{key:"field-construction",remaining:10,onDetach({state,sim}){
        state.constructions.delete(obj)
        state.world?.setConstructions(state.constructions)
        if(state.srdObjects.includes(obj))state.srdObjects=state.srdObjects.filter(o=>o!==obj)
        sim.emit(state,"objectRemoved",actor,{id:obj.id})
    }})
    obj.id=entry.id
    if(range)arm(ctx,entry,obj,range)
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

const drone=a=>!!originRule(a,"drone")
const elite=a=>!!originRule(a,"turret-master")
const distanceLimit=a=>drone(a)?10:elite(a)?60:15
const inRange=(ctx,obj,t)=>!t.dead && t.engaged!==false && !t.srdIsolated && t.currentHP>0 &&
    t.team!==obj.team && t.team!=="neutral" && obj.position && t.position &&
    distance(ctx,obj,t)<=obj.range && (!ctx.state.world || ctx.state.world.lineOfEffect(obj,t))

function watch(ctx,phase,e){
    if(phase!=="move" && phase!=="start")return
    const {actor:t,sim,state,roller,roundStats}=ctx,{device:obj,actor:owner}=e
    if(t===owner && phase==="start")delete obj.order
    if(!obj.order || obj.srdBanished || obj.hp<=0)return
    const inside=inRange(ctx,obj,t)
    if(!inside){obj.order.delete(t);return}
    const entered=!obj.order.has(t)
    obj.order.add(t)
    if(obj.shot===state.round || phase==="move" && !entered || !canSee(ctx,obj,t))return
    obj.shot=state.round
    const unit=e.gunner
    unit.position=obj.position
    unit.currentHP=obj.hp
    sim.emit(state,"action",owner,{actionId:e.strike.id,name:obj.name,targetId:t.id,objectId:obj.id})
    sim.resolveAttackDamage(state,unit,t,e.strike,roller,roundStats,e.strike.attacks[0],null,{candidates:()=>[]})
    if(unit.damageDealt>0){
        owner.damageDealt+=unit.damageDealt
        owner.dealtDamageThisRound=true
        unit.damageDealt=0
    }
    owner.kills+=unit.kills
    unit.kills=0
}

function arm(ctx,entry,obj,range){
    const {actor:a,action}=ctx
    obj.flying=drone(a)
    obj.range=range
    const bonus=mod(a,"int")
    entry.device=obj
    entry.gunner=new a.constructor({id:obj.id,team:a.team,name:obj.name,maxHP:obj.hp,AC:obj.AC,size:obj.size,
        srd:{kind:"construct",features:{},classes:{},poolKeys:{}}})
    entry.strike=new action.constructor({id:"shot-"+obj.id,type:"attack",name:obj.name,range,
        attackBonus:a.proficiencyBonus+bonus,tags:["feature","ranged"],
        damageFormula:"2d4"+signed(bonus),damageType:"force"})
    entry.onPhase=watch
}
function order(ctx,obj){
    const {state,actor}=ctx
    if(obj.flying){
        const targets=enemies(ctx,true)
        const foe=targets.sort((a,b)=>distance(ctx,obj,a)-distance(ctx,obj,b))[0]
        const move=foe && objectRoute(ctx,obj,foe,30,obj.range)
        if(move?.spent>0 && shapePlacement(state,obj,state.combatants)(move.position)){
            obj.position=move.position
            state.world?.setConstructions(state.constructions)
            ctx.sim.emit(state,"objectMoved",actor,{id:obj.id,position:{...obj.position}})
        }
    }
    obj.order=new Set(state.combatants.filter(t=>inRange(ctx,obj,t)))
}

const turrets={
    variants:(_r,a)=>drone(a)||elite(a)?["batch","quick","replace","order"]:["deploy","order"],
    resource:(_a,r,v)=>v==="order"?undefined:r.resource,
    data(a,r,v){
        const name=drone(a)?"Дрон":"Турель"
        const labels={batch:"развернуть все",deploy:"развернуть",quick:"бонусное действие",replace:"вместо атаки",order:"приказ"}
        return {name:name+" · "+labels[v],actionSlot:v==="quick" || v==="order"?"bonus":"action",range:elite(a)?30:5}
    },
    targets(ctx,_ignore,r){
        const {actor,state,action}=ctx
        const v=action.srd.originVariant
        if(v==="order"){
            if(!canSpeakCommand(actor) || !state.constructions?.size)return []
            ctx.devices=[...state.constructions].filter(o=>o.range && o.owner===actor.id && !o.order && !o.srdBanished)
            return ctx.devices.length?self(ctx):[]
        }
        if(!(actor.pools[r.resource]>0))return []
        const size=v==="batch"?actor.pools[r.resource]:1
        ctx.places=plan(ctx,drone(actor),size)
        return ctx.places?.length?self(ctx):[]
    },
    score({actor,devices,places,action}){
        if(devices)return devices.length*12
        const value=6+mod(actor,"int")
        return places.length*value+(action.srd.originVariant==="replace" && maxStrikes(actor)>1?3:0)
    },
    run(ctx,_ts,r){
        const {actor,devices,places,action}=ctx
        if(devices){
            for(const obj of devices)order(ctx,obj)
            return
        }
        for(const [i,at] of places.entries()){
            if(i && !expend(actor,r))break
            deploy(ctx,at,distanceLimit(actor))
        }
        if(action.srd.originVariant==="replace")ctx.sim.finishAttackAction(ctx)
    }
}
export const builders={barricade,turrets}
