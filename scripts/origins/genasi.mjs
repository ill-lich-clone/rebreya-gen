import {saveMultiplier} from "../srd/save-choice.mjs"
import {overlaps} from "../srd/elemental-body.mjs"
import {adjustDamageForTraits} from "../combat/damage-traits.mjs"
import {active,attach,canReact,damage,nearby,push,save,takeReaction} from "../srd/core.mjs"
import {self} from "./active-common.mjs"
import {originRule,charged,expend} from "./rules.mjs"

export const elementWave=(ctx,range)=>ctx.state.combatants.filter(t=>t!==ctx.actor && !t.dead && t.engaged!==false &&
    !t.srdIsolated && nearby(ctx,ctx.actor,t,range) && (!ctx.state.world || ctx.state.world.lineOfEffect(ctx.actor,t)))
const modes={water:["jet"],air:["bonus","strong"],earth:["silt"],fire:["bonus","exchange"]}
const burst={
    variants:r=>modes[r.element]??[],
    cost:(a,r,v)=>v==="strong"?2:1,
    data(a,r,v){
        const ability={actionSlot:v==="exchange"?"action":"bonus",saveDC:12+a.proficiencyBonus}
        if(r.element==="water")return {...ability,name:"Водный плевок",tags:["misty-step"],range:15}
        if(r.element==="earth")return {...ability,name:"Сфера ила",range:5}
        if(r.element==="air")return {...ability,name:v==="strong"?"Поток воздуха • 10 футов":"Поток воздуха",range:5,saveAbility:"str"}
        return {...ability,name:"Всплеск огня",range:10,saveAbility:"dex",damageType:"fire",damageFormula:a.proficiencyBonus+"d4"}
    },
    targets(ctx,ignore,r){
        if(r.element==="earth")return self(ctx)
        if(r.element==="water")return []
        return elementWave(ctx,ctx.action.range)
    },
    score(ctx,ts,r){
        if(r.element==="earth")return ctx.actor.currentHP<=ctx.actor.maxHP*.6?8:3
        const n=ts.reduce((sum,t)=>sum+(t.team===ctx.actor.team?-1.5:1),0)
        if(r.element==="air")return n*(ctx.action.srd.originVariant==="strong"?5:4)
        return n*ctx.actor.proficiencyBonus*2-(ctx.action.actionSlot==="action"?2:0)
    },
    run(ctx,ts,r){
        const {actor,roller,action}=ctx
        if(r.element==="earth"){
            attach(ctx,actor,{key:"origin-silt",remaining:1,anchor:actor,follows:true,
                zone:{kind:"fog",position:{...actor.position},radius:5,clearFor:[actor.id],blockedByWalls:true,halfCover:true}})
            return
        }
        if(r.element==="air"){
            const steps=action.srd.originVariant==="strong"?10:5
            for(const t of ts)if(!save(ctx,t,"str"))push(ctx,t,steps)
            return
        }
        const amount=roller.roll(action.damageFormula)
        for(const t of ts)damage(ctx,t,amount,"fire",saveMultiplier(ctx,t,save(ctx,t,"dex",undefined,{half:true}),"dex"))
        if(action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
    }
}
export const genasiPowers={"element-burst":burst}
export function waterJetFall(ctx,t,h){
    const jet=originRule(t,"element-burst")
    if(jet?.element==="water" && h>=10 && active(ctx,t) && canReact(t) && charged(t,jet) &&
        takeReaction(t) && expend(t,jet))return Math.max(0,h-20)
    return h
}

export function firePassage(ctx){
    const {actor,state}=ctx
    if(!actor.disengaged || !ctx.movedFeet || state.turn?.actor!==actor ||
        originRule(actor,"element-blood")?.element!=="fire")return
    if(actor.firePassageTurn!==state.srdTurn){
        actor.firePassageTurn=state.srdTurn
        actor.burnedByPassage=new Set()
    }
    const touched=actor.burnedByPassage??=new Set()
    for(const t of state.combatants){
        if(t.team===actor.team || t.team==="neutral" || touched.has(t) || !overlaps(state,actor,t))continue
        touched.add(t)
        const action={id:"origin-fire-passage",name:"Родословная генази",type:"srd",tags:[],srd:{key:"origin-fire-passage"}}
        damage({...ctx,action},t,actor.proficiencyBonus,"fire")
        if(actor.dead)return
    }
}
export function burnUnarmed(actor,t,p){
    if(!p || originRule(actor,"element-blood")?.element!=="fire")return
    if(adjustDamageForTraits(p.amount,"fire",t,true)>adjustDamageForTraits(p.amount,p.type,t,p.magical,p.material))p.type="fire"
}
