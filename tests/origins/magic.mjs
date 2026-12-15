import {battle} from "./battle.mjs"
import {additionalSpell} from "../../scripts/origins/additional-spells.mjs"
import {configure,limitedCast} from "../../scripts/heroes/spells.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {applySrdFeatures} from "../../scripts/srd/effects.mjs"
import {projectOrigins} from "../../scripts/origins/projection.mjs"

export function grant(id,opts={}){
    const d={_id:"testOriginParent",name:"Источник",type:"race",system:{identifier:"sample"}}
    const i=configure(additionalSpell(id),d,"innate",2,"wis")
    if(i.system.level)limitedCast(i,"lr",opts.slots!==false)
    i.flags["rebreya-gen"].origin={source:"dndsu",id:"sample",role:"spell",parent:d._id,grant:id,
        slots:!!i.system.level && opts.slots!==false}
    return i
}

export function magic(id,opts={}){
    const c=battle(...opts.rules??[])
    const item=grant(id,opts)
    opts.change?.(item)
    const doc={type:"character",items:[item],system:{attributes:{spellcasting:"wis",spelldc:15}}}
    const prior=c.actor.srd.origins
    applySrdFeatures(c.actor,doc,{CombatActionModel})
    c.actor.srd.origins=prior
    projectOrigins(doc,c.actor,null,[item],CombatActionModel)
    c.target.srd.kind="humanoid"
    c.target.saveBonuses={str:-12,wis:-12,dex:-12,con:-12,int:-12}
    c.roll(.5)
    c.spells=c.actor.actions.filter(a=>a.sourceId===item._id)
    c.spell=c.spells.find(a=>!a.consumesSpellSlot && a.actionSlot!=="bonus")??c.spells.find(a=>!a.consumesSpellSlot)
    c.slot=c.spells.find(a=>a.consumesSpellSlot)
    c.cast=(action=c.spell)=>c.sim.resolveTurnAction(c.state,c.actor,action,c.roller,c.roundStats)
    c.step=(actor=c.actor,phase="start")=>{
        if(phase==="start"){
            c.state.srdTurn++
            c.state.turn={actor}
            actor.actionSlotsRemaining=1
            actor.bonusSpent=actor.turnActionSpent=false
            actor.movementSpent=0
        }
        c.event({...c,actor},phase)
    }
    c.end=()=>c.sim.endConcentration(c.state,c.actor,{reason:"test"})
    return c
}
