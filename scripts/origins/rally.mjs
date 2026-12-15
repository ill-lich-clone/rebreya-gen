import {attach,canHear,canSpeakCommand,effect,mod,nearby} from "../srd/core.mjs"
import {strengthBeforeLoss,raiseStrength} from "../srd/giant-strength.mjs"
import {check} from "../srd/checks.mjs"
import {style} from "./arms.mjs"

const cries={str:"Сила",con:"Выносливость",speed:"Скорость"}
const constitution=a=>a.srd?.itemScores?.con?.value??a.srd?.constitution??10+2*mod(a,"con")
const battleCry={
    variants:()=>Object.keys(cries),
    data:(_a,r,v)=>({name:"Боевой клич · "+cries[v],range:30,actionSlot:"bonus"}),
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        const {actor,state}=ctx
        return state.combatants.filter(t=>!t.dead && t.team===actor.team && t.currentHP>0 && t.engaged!==false &&
            !effect(t,"battle-cry") && canHear(ctx,t,actor,ignore?Infinity:30))
    },
    score({action},ts){
        const v=action.srd.originVariant
        if(v==="speed")return 2+ts.length
        return ts.reduce((n,t)=>n+(v==="str"?strengthBeforeLoss(t)%2*4:constitution(t)%2*Math.min(t.level,6)),0)
    },
    run(ctx,ts){
        const v=ctx.action.srd.originVariant
        for(const t of ts){
            const con=constitution(t),str=strengthBeforeLoss(t)
            if(v==="str" && str>=30 || v==="con" && con>=30)continue
            const entry=attach(ctx,t,{key:"battle-cry",remaining:10,speedChange:v==="speed"?10:0})
            if(v==="str")entry.onDetach=raiseStrength(t,str+1,ctx.state)
            if(v!=="con")continue
            const {srd,abilityMods,saveBonuses}=t
            const old=srd.constitution,save=saveBonuses.con,bonus=con%2
            srd.constitution=con+1
            if(bonus){
                saveBonuses.con=(save??abilityMods.con)+1
                abilityMods.con++
                entry.hp=t.level
                ctx.sim.refreshMaximumHP(t)
                t.currentHP=Math.min(t.maxHP,t.currentHP+t.level)
            }
            entry.onDetach=()=>{
                if(old==null)delete srd.constitution
                else srd.constitution=old
                if(save==null)delete saveBonuses.con
                else saveBonuses.con=save
                abilityMods.con-=bonus
            }
        }
    }
}
const insight=t=>10+(t.srd?.skills?.ins?.total??mod(t,"wis"))
const provoke={
    variants:()=>["bonus","attack"],
    data:(_a,r,v)=>({name:"Провоцировать",range:10,actionSlot:v==="bonus"?"bonus":"action"}),
    allowed:({actor,state})=>canSpeakCommand(actor) && actor.provokeTurn!==(state.srdTurn??0),
    targets(ctx,ignore){
        const {state,actor,action}=ctx
        return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.dead && t.currentHP>0 && canHear(ctx,t,actor,ignore?Infinity:action.range))
    },
    score:({actor,action},ts)=>actor.currentHP*3<actor.maxHP?0:ts.length*(action.actionSlot==="bonus"?4:1),
    run(ctx,ts){
        const {actor,state,action}=ctx
        actor.provokeTurn=state.srdTurn??0
        const score=check(ctx,actor,"cha",Math.min(...ts.map(insight)),{skill:"itm"})
        const penalty=actor.proficiencyBonus+Number(style(actor,"chain","bind") && actor.actions.some(a=>a.srd?.mastery==="chain"))
        for(const t of ts)if(score>=insight(t)){
            t.provoked=attach(ctx,t,{key:"provoked",penalty,remaining:1,active:false,
                onDetach(){delete t.provoked}})
        }
        if(action.actionSlot==="action")ctx.sim.finishAttackAction(ctx,ts[0])
    }
}
export function checkTaunt(ctx){
    const r=ctx.actor.provoked
    r.active=!r.actor.dead && r.actor.currentHP>0 && nearby(ctx,r.actor,ctx.actor,r.action.range)
}
export function tauntBonus(actor,t){
    const r=actor?.provoked
    return !r?.active || r.actor.dead || !r.actor.currentHP?0:r.actor===t?2:-r.penalty
}
export const rallyPowers={provoke,"battle-cry":battleCry}
