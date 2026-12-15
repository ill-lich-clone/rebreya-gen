import {enterGroup} from "../combat/summon-turns.mjs"
import {bindGroup} from "../srd/summon-control.mjs"
import {rings,fitsLevel,shapePlacement} from "../srd/summon-placement.mjs"

const key="infused-servant"
export function servantCard(actor){
    if(actor.srd?.infusion?.mode!== "servant" || actor.srd.origins?.rules.infusions?.[0]?.mode!=="servant")return
    const hp=Math.max(1,1+(actor.abilityMods.int||0)+(actor.srd.classes?.artificer||0))
    return {id:key+"-"+actor.srd.infusion.id,name:"Слуга-гомункул",srd:{key},hp}
}

// The character brought the infused gem into the encounter. Join once,
// after placement and initiative. The command is paid each individual turn.
export function placeServant(sim,state,actor,roller){
    const action=servantCard(actor)
    if(!action || actor.dead || actor.engaged===false || !actor.position || actor.servantAttempted)return
    actor.servantAttempted=true
    const pb=actor.proficiencyBonus
    const abilityMods={str:-3,dex:2,con:1,int:0,wis:0,cha:-2}
    const servant=new actor.constructor({id:actor.id+"-servant",name:action.name,team:actor.team,
        AC:13,maxHP:action.hp,abilityMods,saveBonuses:{...abilityMods,dex:2+pb},proficiencyBonus:pb,
        movement:{walk:20,fly:30},senses:{darkvision:60},passivePerception:10+pb*2,stealth:pb+2,
        size:{width:.5,height:.5},depth:.5,immunities:["poison"],conditionImmunities:["poisoned","exhaustion"],
        srd:{kind:"construct",features:{evasion:true},classes:{},poolKeys:{},sizeRank:0,evasion:true,
            skills:{prc:{ability:"wis",total:pb*2},ste:{ability:"dex",total:2+pb}}},
        actions:[{id:"force-strike",name:"Силовой удар",type:"attack",actionSlot:"action",
            tags:["rwak","weaponAttack","ranged","magical"],range:30,attackBonus:pb+(actor.abilityMods.int||0),
            damageFormula:"1d4+"+pb,damageType:"force"}]})
    const place=shapePlacement(state,servant,state.combatants)
    for(const position of rings(state.world?.grid??{type:1,feet:5},actor.position,2)){
        if(!fitsLevel(state,servant,position) || !place(position) ||
            state.world && !state.world.lineOfEffect(actor,{position,size:servant.size}))continue
        servant.position=position
        break
    }
    if(!servant.position){
        state.warnings.push(actor.name+" · нет места для гомункула")
        return
    }
    servant.summonProfile=key
    enterGroup(sim,state,actor,roller,[servant],{action,key,count:1,slot:0,shared:true})
    bindGroup({sim,state,actor,roller,action,key},[servant],{remaining:Infinity,shared:true,servant:true})
    actor.infusedServant=servant
}
