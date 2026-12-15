import {share} from "./rounding.mjs"
import {applyCondition,attach,damage,detach,mod,nearby,save} from "../srd/core.mjs"
import {strengthBeforeLoss,raiseStrength} from "../srd/giant-strength.mjs"
import {magicalAttack} from "../combat/damage-traits.mjs"
import {expend,originRules} from "./rules.mjs"

const source=(ctx,id)=>({...ctx,action:{id:"element-"+id,name:"Мастер стихии",tags:["magical"],
    srd:{key:"element-"+id,secondary:true}},concentrationId:null})
function mark(ctx,t,key,onTarget,extra={}){
    const next=source(ctx,key)
    const entry=attach(next,t,{key:"element-"+key,remaining:1,expireOnTarget:onTarget,expireEnd:!onTarget,
        onDetach(){if(t[key]===entry)delete t[key]},...extra})
    t[key]=entry
    return entry
}
function condition(ctx,t,id,dc){
    const turn=source(ctx,id)
    if(dc && save(turn,t,"con",dc))return
    if(applyCondition(turn,t,id))attach(turn,t,{condition:id,expireOnTarget:true,remaining:1})
}
const dealt=(action,parts,id)=>parts?.length?parts.some(p=>p.type===id && (p.adjusted??p.amount)>0):action.damageType===id
function basic(ctx,t,type,dc,critical){
    const {actor:a,state}=ctx
    switch(type){
        case "thunder": condition(ctx,t,critical?"paralyzed":"deafened",dc);break
        case "radiant": mark(ctx,t,"radiantBrand",false);break
        case "acid": mark(ctx,t,"acidBrand",true);break
        case "necrotic": mark(ctx,t,"fadedLife",true);break
        case "fire": mark(ctx,t,"fireBrand",false);break
        case "psychic": mark(ctx,t,"psychicBrand",true);break
        case "force":{
            const other=state.combatants.find(b=>b!==t && b.team!==a.team && b.team!=="neutral" && b.currentHP>0 &&
                !b.dead && b.engaged!==false && !b.hidden && nearby(ctx,t,b,10) && state.world?.canSee?.(a,b)!==false)
            if(other)damage(source(ctx,"force"),other,a.proficiencyBonus,"force")
            break
        }
        case "cold":attach(source(ctx,"cold"),t,{key:"origin-chill",remaining:1,speedChange:-10});break
        case "lightning":mark(ctx,t,"shockBrand",true)
    }
}
function specialize(ctx,t,type,dc){
    const {actor,state}=ctx
    switch(type){
        case "radiant":condition(ctx,t,"blinded",dc);break
        case "acid":mark(ctx,t,"acidArmor",false,{armorChange:-2});break
        case "necrotic":{
            if(t.weakenedBody)detach(ctx,t.weakenedBody)
            const e=mark(ctx,t,"weakenedBody",true)
            const undo=raiseStrength(t,Math.max(1,strengthBeforeLoss(t)-3),state,true)
            const end=e.onDetach
            e.onDetach=()=>{undo?.();end()}
            break
        }
        case "fire":condition(ctx,t,"stunned",dc);break
        case "force":
            applyCondition(source(ctx,"force"),t,"prone")
            attach(source(ctx,"force"),t,{key:"element-force",remaining:1,expireOnTarget:true,speedChange:-10})
            break
        case "cold":mark(ctx,t,"fireWeakness",false,{bonus:share(actor,actor.level)});break
        case "lightning":
            for(const other of state.combatants)if(other!==t && !other.dead && other.engaged!==false && nearby(ctx,t,other,10))
                other.reactionAvailable=false
            t.reactionAvailable=false
            break
    }
}
export function elementalHit(ctx,{target:t,action,critical,parts,saveMargin}){
    const {actor:a,state}=ctx
    if(!action || action.environmental || action.srd?.secondary || t.dead || t===a || !ctx.roller)return
    if(t.radiantBrand && t.currentHP>0 && dealt(action,parts,"necrotic")){
        const turn=source({...ctx,actor:t.radiantBrand.actor},"radiant-extra")
        damage(turn,t,ctx.roller.die(4),"radiant")
    }
    if(!t.currentHP || t.dead)return
    const turn=state.srdTurn??0
    for(const r of originRules(a,"element-master")){
        const type=r.damage
        if(!dealt(action,parts,type))continue
        const fresh=a.elementTurn?.[type]!==turn
        const eligible=saveMargin>=5 || critical && (magicalAttack(action) || action.srd?.magical || action.tags?.includes("magical"))
        const special=eligible && type!=="psychic" && (type!=="thunder" || fresh) && expend(a,r)
        if(!fresh && !special)continue
        const dc=a.srd.spellDC || 8+a.proficiencyBonus+Math.max(mod(a,"int"),mod(a,"wis"),mod(a,"cha"))
        if(fresh){
            ;(a.elementTurn??={})[type]=turn
            basic(ctx,t,type,dc,special)
        }
        if(special)specialize(ctx,t,type,dc)
    }
}
export function consumeMark(ctx,t,key){
    const e=t[key]
    if(!e)return 0
    detach(ctx,e)
    return key==="fireBrand"?share(e.actor,e.actor.proficiencyBonus):ctx.roller.die(4)
}
export function acidStrike(ctx){
    const {state,actor}=ctx,e=actor.acidBrand
    if(!e || state.turn?.actor!==actor || e.createdTurn===state.srdTurn)return
    const turn=source({...ctx,actor:e.actor},"acid-extra")
    detach(ctx,e)
    damage(turn,actor,e.actor.proficiencyBonus,"acid")
}
