import {expertTarget} from "../combat/hunters-mark.mjs"
import {canSee} from "../srd/core.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {attach,canRegainHP,detach,healableHP,isWeapon,mod} from "../srd/core.mjs"
import {watchMark,forgetMark} from "../combat/hunters-mark.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {expend,originRule} from "./rules.mjs"
import {hasHitDie,spendHitDice} from "./hit-dice.mjs"
import {self} from "./active-common.mjs"

const base=a=>originRule(a,"hunter-base")?.ability??(mod(a,"wis")>=mod(a,"int")?"wis":"int")
const assign=(state,hunt,foe)=>{
    hunt.foe=foe
    delete hunt.moveOn
    watchMark(state,foe,hunt)
}
export function hunterTurn(ctx){
    const hunt=ctx.actor.originHunt
    if(hunt.afterTurn==null)return
    if(hunt.moveOn==null)hunt.moveOn=ctx.state.srdTurn
    else if(hunt.moveOn!==ctx.state.srdTurn)detach(ctx,hunt)
}

export function hunterHit(ctx,{target,action,attackPart},add){
    const {actor:a,state}=ctx
    if(a.srdRaging || target.team===a.team || target.currentHP<=0)return
    const turn=state.srdTurn??0
    let hunt=a.originHunt
    if(!hunt){
        const rule=originRule(a,"hunter-mark")
        if(!rule || a.concentration || !expend(a,rule))return
        const name="Метка охотника · егерь"
        const id=a.id+":origin-hunt:"+(state.srdSerial??0)
        const source={name,tags:[],srd:{key:"origin-hunt"}}
        hunt=attach({...ctx,action:source,concentrationId:id},a,{remaining:10,ability:base(a)})
        a.concentration={id,actionName:name,label:name}
        a.originHunt=hunt
        a.actionUses[name]=(a.actionUses[name]??0)+1
        hunt.onDetach=()=>{
            forgetMark(state,hunt)
            if(a.originHunt===hunt)delete a.originHunt
        }
        assign(state,hunt,target)
    }else if(hunt.moveOn===turn && state.turn?.actor===a && (isWeapon(action)||isWeapon(attackPart))){
        forgetMark(state,hunt)
        assign(state,hunt,target)
    }
    if(hunt.foe!==target || state.turn?.actor!==a || a.huntUsedOn===turn ||
        !(attackPart?.damageFormula || action.damageFormula || attackPart?.damageParts?.length))return
    a.huntUsedOn=turn
    add(a.level>=17?"1d12":a.level>=11?"1d10":a.level>=5?"1d8":"1d6")
}

const expected=a=>Math.max(1,4.5+mod(a,base(a)))
const tireless={
    data:()=>({name:"Неутомимый",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor:a})=>a.tempHP<expected(a),
    score:({actor:a})=>expected(a)-a.tempHP,
    run({actor:a,roller}){offerTemporaryHP(a,Math.max(1,roller.die(8)+mod(a,base(a))))}
}
const respite={
    data:()=>({name:"Передышка",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor:a})=>hasHitDie(a) && canRegainHP(a) && healableHP(a)>0,
    score:({actor:a})=>Math.min(healableHP(a),Math.max(1,5+mod(a,"con"))),
    run(ctx){spendHitDice(ctx,ctx.actor)}
}
export const huntPowers={tireless,respite}

// The feat modifies only the version granted by Ловец. A class spell with
// the very same identifier retains its own concentration and cost.
export function expertHit(ctx,{target,action,attackPart,critical},add){
    const {actor:a,sim,state,roller}=ctx
    if(target.team===a.team || target.currentHP<=0 || antimagicAt(state,target))return
    const weapon=isWeapon(action)||isWeapon(attackPart)
    if(!expertTarget(a,target)){
        if(a.activeEffects?.some(e=>e.kind==="hunters-mark" && e.remainingRounds>0) || a.srdSlowed ||
            antimagicAt(state,a) || !canSee(ctx,a,target))return
        let cast
        for(const mode of a.actions){
            if(!mode.srd?.expertMark || mode.srd.metamagic)continue
            const free={...mode,actionSlot:"free"}
            if(!sim.isActionAvailable(free,state.options,a) || !sim.canTarget(state,a,target,free))continue
            cast=free
            if(!cast.consumesSpellSlot)break
        }
        if(!cast)return
        const slot=sim.consumeAction(a,cast)
        sim.observeSpell(state,a,cast)
        sim.emit(state,"action",a,{actionId:cast.id,name:cast.name,targetId:target.id})
        if(ctx.event({...ctx,action:cast},"counter",{action:cast,slot:slot || cast.spellLevel}))return
        sim.resolveEffectAction(state,a,cast,roller,slot,[target])
        if(!expertTarget(a,target))return
        add("1d8")
    }else if(!weapon)return
    // Two regular critical dice are already handled by the base damage roll.
    if(critical)add(String(roller.die(8)))
}
