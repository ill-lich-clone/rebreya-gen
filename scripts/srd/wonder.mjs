import {fixedPattern} from "./faerie-fire.mjs"
import { applyCondition, attach, canSee, damage, detach, has, nearby, save } from "./core.mjs"
import { srdRule } from "./rules.mjs"
import { appearAnimal, resize } from "./forms.mjs"

// Inclusive upper limits from Compendium.dnd5e.tables.RollTable.X03rbSjVcNNJNqa8.
// The spell activities are possible results, never separate choices for the AI.
export const wonderResults = [
    [5,"slow"],[10,"faerie-fire"],[15,"stun"],[20,"gust-of-wind"],[25,"detect-thoughts"],
    [30,"stinking-cloud"],[33,"rain"],[36,"animal"],[46,"lightning-bolt"],[49,"butterflies"],
    [53,"enlarge"],[58,"darkness"],[62,"grass"],[65,"ethereal-object"],[69,"reduce"],
    [79,"fireball"],[84,"invisibility"],[87,"leaves"],[90,"gems"],[95,"flash"],
    [97,"blue"],[100,"stone"]
]

const members = (ctx,center,range) => ctx.state.combatants.filter(t=>
    !t.dead && t.position && nearby(ctx,center,t,range))

function line(ctx, target, length) {
    const { actor, state } = ctx
    const feet=state.world?.grid?.feet || 5
    const center=t=>({x:t.position.x+t.size.width/2,y:t.position.y+t.size.height/2})
    const p=center(actor), end=center(target)
    const dx=end.x-p.x, dy=end.y-p.y, norm=Math.hypot(dx,dy) || 1
    return members(ctx,actor,length).filter(t=>{
        if (t===actor) return false
        const q=center(t), x=q.x-p.x, y=q.y-p.y
        const half=(Math.abs(dx)*t.size.height+Math.abs(dy)*t.size.width)/(2*norm)
        return x*dx+y*dy>0 && Math.abs(x*dy-y*dx)/norm < half+2.5/feet
    })
}

function placement(ctx,key,target) {
    if (key==="invisibility") return [ctx.actor]
    if (key==="lightning-bolt") return line(ctx,target,Math.max(100,ctx.sim.distance(ctx.state,ctx.actor,target)))
    if (key==="fireball") return members(ctx,target,20)
    if (key==="slow") {
        const choices=members(ctx,target,20).filter(t=>t!==target)
        const selected=[target]
        while (selected.length<6 && choices.length) selected.push(choices.splice(ctx.roller.die(choices.length)-1,1)[0])
        return selected
    }
    return [target]
}

function field(ctx,key,target,kind,radius,remaining) {
    const zone={kind,radius,position:{...target.position,levelId:target.levelId??target.position.levelId,
        elevation:target.elevation??target.position.elevation}}
    return attach(ctx,ctx.actor,{key,zone,remaining,rule:{},triggered:new Map(),occupants:new Set()})
}

function stone(ctx,target) {
    const result={}
    if (save(ctx,target,"con",15,{result})) return
    if (result.total<=10) return applyCondition(ctx,target,"petrified")
    if (!applyCondition(ctx,target,"restrained")) return
    attach(ctx,target,{key:"wonder-stone",condition:"restrained",onPhase(turn,phase,entry) {
        if (phase!=="end" || turn.actor!==target || entry.createdTurn===turn.state.srdTurn) return
        const next={...ctx,roller:turn.roller,roundStats:turn.roundStats}
        const success=save(next,target,"con",15)
        detach(next,entry)
        if (!success) applyCondition(next,target,"petrified")
    }})
}

export function rollWonder(ctx,target) {
    const { actor, action, state, roller, sim }=ctx
    const roll=roller.die(100)
    const [,key]=wonderResults.find(([max])=>roll<=max)
    sim.log(state,actor.name+" · "+action.name+" d100="+roll+" "+key+" → "+target.name)
    sim.emit(state,"wonder",actor,{targetId:target.id,roll,key})
    const spell=action.srd.spells[key]
    if (spell) {
        if (actor.turnSpellCast) actor.turnSpellCast.actionLeveled=true
        const cast={...action,id:action.sourceId+"-"+spell.id,name:action.name+" · "+key,
            tags:["magicItem","spell",key],spellLevel:spell.level,costs:[],srd:{key,level:spell.level,fromWonder:true}}
        const rule=key==="detect-thoughts" ? {family:"buff",concentration:true,rounds:10} : srdRule(key)
        const casting={...ctx,action:cast,key,rule,slot:spell.level,up:0}
        return {ctx:casting,targets:key==="faerie-fire" ? fixedPattern(casting,target) : placement(ctx,key,target)}
    }
    switch(key) {
        case "stun":
            if (applyCondition(ctx,actor,"stunned")) attach(ctx,actor,{key:"wonder-stun",condition:"stunned",remaining:1})
            break
        case "rain": field(ctx,key,target,"rain",60,1); break
        case "butterflies": field(ctx,key,target,"fog",30,100); break
        case "animal": appearAnimal(ctx,target,roller.die(100)); break
        case "grass": {
            const grass=state.srdZones?.some(e=>e.key==="grass" && nearby(ctx,target,e.anchor,60))
            const entry=field(ctx,key,target,grass?"difficultTerrain":"grass",60,grass?10:Infinity)
            entry.anchor={position:{...target.position},size:{width:1,height:1}}
            entry.zone.grounded=true
            break
        }
        case "enlarge": case "reduce": {
            const subject=key==="reduce" ? actor : target
            const reduced=key==="reduce"
            if (!reduced && save(ctx,target,"con",15)) break
            resize(ctx,attach(ctx,subject,{key:"enlarge-reduce",remaining:10}),reduced)
            break
        }
        case "gems": {
            const targets=line(ctx,target,30)
            const count=roller.die(4)*10
            for (const t of targets) damage(ctx,t,Math.floor(count/targets.length),"bludgeoning")
            break
        }
        case "flash":
            for (const t of members(ctx,actor,30)) {
                if (has(t,"blinded") || !canSee(ctx,t,actor) || save(ctx,t,"con",15)) continue
                if (applyCondition(ctx,t,"blinded"))
                    attach(ctx,t,{key:"wonder-flash",condition:"blinded",remaining:10,repeatSave:"con"})
            }
            break
        case "stone": stone(ctx,target); break
        case "blue": sim.log(state,target.name+" — синяя кожа, дней "+roller.die(10)); break
        case "leaves": sim.log(state,target.name+" — вырастают листья"); break
        case "ethereal-object": sim.log(state,"Исчезновение предмета по выбору мастера пропущено"); break
        default: sim.log(state,"Нет доступной активности для "+key)
    }
}
