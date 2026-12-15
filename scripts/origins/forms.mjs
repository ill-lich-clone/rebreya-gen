import {active,attach,canSee,damage,effect,has,isWeapon,mod,nearby,save} from "../srd/core.mjs"
import {batForm} from "./dhampir.mjs"
import {onFlightEnd} from "../srd/flight.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {adjustDamageForTraits} from "../combat/damage-traits.mjs"
import {charged,expend,originAmount,originRule} from "./rules.mjs"
import {control,difficulty,emitUse,enemies,self,signed} from "./active-common.mjs"

const versions={shroud:"Саван смерти",wings:"Сияющая душа",radiance:"Испускание сияния"}
const formKey=r=>"origin-"+r.key
export function grantForm(ctx,extra){
    const {actor}=ctx
    const entry=attach(ctx,actor,{remaining:10,...extra})
    if(extra.flight){
        if(extra.hover && !actor.srd.hover){
            actor.srd.hover=true
            entry.onDetach=()=>{actor.srd.hover=false}
        }
        onFlightEnd(ctx,entry)
    }
    return entry
}

function activeLight(actor,bright,dim){
    return {zone:{kind:"light",position:{...actor.position},radius:bright,dimRadius:dim,feature:true},anchor:actor,follows:true}
}
const revelation={
    data(a,r){return {name:versions[r.mode],saveDC:r.reb?difficulty(a,{ability:"class"}):8+a.proficiencyBonus+mod(a,"cha"),
        saveAbility:"cha",srd:{magical:true,control:"frightened"}}},
    allowed:({actor})=>!effect(actor,"origin-revelation"),
    targets:self,
    score({actor,state},targets,r){
        if(r.mode==="radiance" && actor.currentHP<actor.maxHP/3 && r.slot==="action")return 0
        return r.slot==="action"?Math.max(5,actor.level*1.5):10
    },
    run(ctx,ts,r){
        const {actor,state}=ctx
        const old=r.slot==="action"
        const flight=r.mode==="wings"?(r.flight || (old?30:actor.movement?.walk || actor.speed)):0
        const entry=grantForm(ctx,{key:formKey(r),flight,trait:r,
            ...(r.mode==="radiance" && activeLight(actor,10,20))})
        if(r.mode!=="shroud")return
        for(const t of state.combatants){
            if(actor===t || !old && t.team===actor.team || t.dead || !t.currentHP || t.engaged===false ||
                !nearby(ctx,actor,t,10) || !canSee(ctx,t,actor) || save(ctx,t,"cha"))continue
            control(ctx,t,"frightened",{key:"origin-shroud",expireEnd:true,...r.reb&&{expireOnTarget:true}})
        }
        return entry
    }
}
export function revealAtInitiative(ctx){
    const {actor,state}=ctx
    const r=originRule(actor,"revelation")
    if(!r?.initiative || !charged(actor,r) || !active(ctx,actor) || !revelation.allowed(ctx))return
    const action=actor.actions.find(a=>a.srd?.originKey===r.key && !a.disabled)
    if(!action || !expend(actor,r))return
    const next={...ctx,action}
    actor.actionUses[action.name]=(actor.actionUses[action.name]??0)+1
    emitUse(next,actor)
    revelation.run(next,[actor],r)
}

export function revealedDamage(ctx,target,action){
    const {actor,state}=ctx
    const entry=effect(actor,"origin-revelation")
    if(!entry || actor===target || actor.team===target.team || target.currentHP<=0 || action.transferred ||
        !(action.type==="attack" || action.tags?.includes("spell")))return 0
    const r=entry.trait,turn=state.srdTurn??0
    if(!r.reb && state.turn?.actor && state.turn.actor!==actor || entry.hit===turn)return 0
    const type=r.mode==="shroud" && !r.reb?"necrotic":"radiant"
    const value=originAmount(actor,r.amount,r)
    const applied=state.options.useResistances===false?value:adjustDamageForTraits(value,type,target,true)
    if(applied>0)entry.hit=turn
    return applied
}
export function formEnd(ctx){
    const {actor,state}=ctx
    const glow=effect(actor,"origin-revelation")
    if(glow?.trait.mode!=="radiance" || actor.dead)return
    const old=glow.trait.slot==="action"
    const amount=old?Math.ceil(actor.level/2):actor.proficiencyBonus
    for(const t of state.combatants)if(!t.dead && (old || t!==actor) && t.engaged!==false &&
        nearby(ctx,actor,t,10) && (!state.world || actor===t || state.world.lineOfEffect(actor,t)))
        damage({...ctx,action:glow.action},t,amount,"radiant")
}

function bite(ctx,target){
    const {actor,sim,state,roller,roundStats,action}=ctx
    const bonus=mod(actor,"str")
    const swing=new action.constructor({id:"origin-longtooth",name:"Длиннозуб",type:"attack",actionSlot:"bonus",
        attackBonus:actor.proficiencyBonus+bonus,tags:["weaponAttack","mwak","melee","unarmed","str"],
        damageType:"piercing",damageFormula:"1d6"+signed(bonus)})
    sim.resolveAttackDamage(state,actor,target,swing,roller,roundStats)
}
const shifting={
    variants:r=>r.mode==="fang"?["transform","bite"]:["transform"],
    data(a,r,v){return {name:v==="bite"?"Длиннозуб":"Смена формы",actionSlot:"bonus",range:5}},
    resource:(a,r,v)=>v==="bite"?null:r.resource,
    allowed:({actor,action})=>!!effect(actor,"origin-shifting")===(action.srd.originVariant==="bite"),
    targets:(ctx,ignore)=>ctx.action.srd.originVariant==="bite"?enemies(ctx,ignore):[ctx.actor],
    score:()=>7,
    run(ctx,[target],r){
        const {actor,roller}=ctx
        if(ctx.action.srd.originVariant==="bite")return bite(ctx,target)
        const bear=r.mode==="bear"
        const amount=r.modern?2*actor.proficiencyBonus:Math.max(1,actor.level+mod(actor,"con"))
        offerTemporaryHP(actor,amount+(bear?roller.die(6):0))
        grantForm(ctx,{key:formKey(r),mode:r.mode,...bear && {activeEffect:{acBonus:1}},
            ...r.mode==="swift" && {speedChange:10}})
        if(r.mode==="fang" && r.modern){
            const t=enemies(ctx)[0]
            if(t)bite(ctx,t)
        }
    }
}
export function wildHunt(ctx,t){
    return effect(t,"origin-shifting")?.mode==="wild" && active(ctx,t) && nearby(ctx,t,ctx.actor,30)
}

const gem={
    data:()=>({name:"Полёт самоцветного дракона",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor})=>!effect(actor,"origin-gem-flight"),
    score:ctx=>ctx.actor.movement.fly?0:4,
    run(ctx,ts,r){grantForm(ctx,{key:formKey(r),flight:ctx.actor.movement.walk || ctx.actor.speed,hover:true})}
}
const ward={
    data:()=>({name:"Цветная защита"}),
    allowed:({actor})=>!effect(actor,"origin-chromatic-ward"),
    targets:self,
    score({actor,state},ts,r){
        if(state.options.useResistances===false)return 0
        return state.combatants.some(t=>t.team!==actor.team && t.engaged!==false && !t.dead &&
            t.actions?.some(a=>!a.disabled && a.damageParts?.some(p=>p.type===r.damage)))?14:0
    },
    run(ctx,ts,r){grantForm(ctx,{key:formKey(r),activeEffect:{immunities:[r.damage]}})}
}
export const forms={"dhampir-strike":batForm,revelation,shifting,"gem-flight":gem,"chromatic-ward":ward}
