import {intersectsTemplate,pointPosition,strikePlacements,templateBody} from "../combat/template-geometry.mjs"
import {applyCondition,attach,effect,has,nearby,push,save,sizeRank,srdCanTarget} from "./core.mjs"
import {body} from "../scene/geometry.mjs"

const hostile=(actor,t)=>actor.team!==t.team && t.team!=="neutral" && t.engaged!==false && !t.dead && t.currentHP>0
const ready=({sim,state,actor},a)=>a && sim.isActionAvailable(a,state.options,actor,false,true)
const card=(ctx,key)=>ctx.actor.actions.find(a=>a.srd?.key===key && ready(ctx,a))
const bite=ctx=>ctx.actor.actions.find(a=>a.sourceId===ctx.action.srd.roper && a.type==="attack" && ready(ctx,a))
const free=(actor,s)=>s.limit-(actor.srdBrokenTendrils ?? s.spent)-(actor.srdTendrils?.size??0)
const tied=(actor,t)=>t.srdEffects?.some(e=>e.tendril && e.actor===actor)
const legal=(ctx,t,action,ignore)=>hostile(ctx.actor,t) &&
    (ignore || ctx.sim.canTarget(ctx.state,ctx.actor,t,action))

function strikes(ctx,action,ignore) {
    const {actor,state,sim}=ctx
    const s=action.srd
    if (s.tendril ? free(actor,s)<=0 : actor.srdHold) return []
    return state.combatants.filter(t=>legal(ctx,t,action,ignore) && !t.conditionImmunities.includes("grappled") &&
        (s.tendril ? !tied(actor,t) : sizeRank(t)<=2))
        .sort((a,b)=>sim.distance(state,actor,a)-sim.distance(state,actor,b) || a.currentHP-b.currentHP)
}

function toReel({sim,state,actor}) {
    const list=[]
    for (const entry of actor.srdTendrils ?? []) {
        const t=entry.target
        if (!t.dead && sim.distance(state,actor,t)>5 && nearby({sim,state},actor,t,entry.reach)) list.push(entry)
    }
    return list.sort((a,b)=>sim.distance(state,actor,a.target)-sim.distance(state,actor,b.target))
}

export function gripTargets(ctx,ignoreRange=false) {
    const {actor,state,action}=ctx
    const s=action.srd
    if (s.spittle) return spittleTargets(ctx,ignoreRange)
    if (s.gripStrike) return strikes(ctx,action,ignoreRange)
    if (s.poisonGrip) return [actor.srdHold,actor.srdSecondHold].filter(e=>e?.claw && legal(ctx,e.target,action,false) &&
        !e.target.conditionImmunities.includes("poisoned") && !has(e.target,"paralyzed") &&
        !effect(e.target,s.key)).map(e=>e.target)
    if (s.roper) {
        const first=card(ctx,"roper-tendril")
        const list=first && strikes(ctx,first,ignoreRange)
        if (list?.length) return list
        const teeth=bite(ctx)
        const close=teeth && state.combatants.filter(t=>legal(ctx,t,teeth,ignoreRange))
        if (close?.length) return close
        if (!card(ctx,"roper-reel")) return []
    }
    return toReel(ctx).map(e=>e.target)
}

function payPart(ctx,action) {
    const {sim,state,actor}=ctx
    sim.consumeAction(actor,action,{withinAttack:true})
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name})
}

function pull(ctx,links) {
    const {actor,action,state,sim}=ctx
    const grid=state.world?.grid ?? {type:1,feet:5}
    for (const link of links) {
        if (link.removed || !sim.canAct(actor)) continue
        const t=link.target
        const origin=body(grid,actor),start=body(grid,t)
        const vector={x:origin.x-start.x,y:origin.y-start.y}
        push(ctx,t,action.srd.reel,{vector,followStep:p=>{
            if (link.removed || !sim.canAct(actor) || sim.distance(state,actor,t)<=5) return false
            return !!state.world || !state.combatants.some(v=>v!==t && !v.dead &&
                v.position?.x===p.x && v.position.y===p.y)
        }})
    }
}

function strike(ctx,action,target) {
    const {sim,state,actor,roller,roundStats}=ctx
    const attack={...action,type:"attack"}
    sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats)
}

function roperSequence(ctx) {
    const {sim,state,actor,roller,roundStats}=ctx
    const acting=()=>sim.canAct(actor) && !sim.getWinner(state)
    const reach=card(ctx,"roper-tendril")
    let attempted=false
    for (let i=0;reach && i<4 && acting() && (!actor.srdSlowed || !attempted);i++) {
        if (!ready(ctx,reach)) break
        const target=strikes(ctx,reach,false)[0]
        if (!target) break
        payPart(ctx,reach)
        attempted=true
        strike(ctx,reach,target)
    }
    if (!acting()) return
    const reel=card(ctx,"roper-reel")
    const links=reel && toReel(ctx)
    if (links?.length) {
        payPart(ctx,reel)
        pull({...ctx,action:reel},links)
    }
    if (!acting() || attempted && actor.srdSlowed) return
    const teeth=bite(ctx)
    if (!teeth || !sim.canActionAffectAnyTarget(state,actor,teeth)) return
    payPart(ctx,teeth)
    sim.resolveOffenseEffects(state,actor,teeth,roller,roundStats)
}

export function castGrip(ctx,target,targets) {
    const {action}=ctx
    if (action.srd.spittle) {
        for (const t of targets) if (!t.conditionImmunities.includes("blinded") &&
            !save(ctx,t,action.saveAbility) && applyCondition(ctx,t,"blinded"))
            attach(ctx,t,{condition:"blinded",remaining:1,expireEnd:true})
        return
    }
    if (action.srd.roper) return roperSequence(ctx)
    if (action.srd.gripStrike) return strike(ctx,action,target)
    if (action.srd.reel) return pull(ctx,toReel(ctx))
    if (!save(ctx,target,"con") && applyCondition(ctx,target,"poisoned")) {
        const frozen=applyCondition(ctx,target,"paralyzed")
        attach(ctx,target,{condition:frozen?"poisoned paralyzed":"poisoned",endsWith:"poisoned",expireOnTarget:true})
    }
}

export function followGrip(ctx,key) {
    if (!ctx.sim.canAct(ctx.actor) || ctx.sim.getWinner(ctx.state)) return
    const action=card(ctx,key)
    if (!action) return
    const next={...ctx,action,key}
    const targets=gripTargets(next)
    if (targets.length) {
        payPart(ctx,action)
        castGrip(next,targets[0],targets)
    }
}

export function catchTendril(ctx,target) {
    const {actor,action,sim,state}=ctx
    if (!sim.canAct(actor) || free(actor,action.srd)<=0 || tied(actor,target) ||
        !nearby(ctx,actor,target,action.range) || !applyCondition(ctx,target,"grappled")) return
    const restrained=applyCondition(ctx,target,"restrained")
    const links=actor.srdTendrils??=new Set()
    const objects=state.srdWebs??=new Set()
    const entry=attach(ctx,target,{key:"grapple",condition:restrained?"grappled restrained":"grappled",
        tendril:true,webHP:10,escapeDC:action.srd.constrictDC,remaining:Infinity,reach:action.range,
        onDetach(_,e) {
            objects.delete(e)
            links.delete(e)
            if (!links.size) delete actor.srdTendrils
        }})
    links.add(entry)
    objects.add(entry)
}


// A point within sight has a separate range from the flash around it.
// Try the neighbouring points too, so a bite needn't blind the attacker.
function spittleTargets(ctx,ignore) {
    const {actor,sim,state,action}=ctx
    const {radius}=action.srd
    const {world}=state
    const grid=world?.grid ?? {type:1,feet:5}
    const effective={...action,range:action.range+radius}
    const susceptible=t=>!has(t,"blinded") && !t.conditionImmunities.includes("blinded")
    const anchors=state.combatants.filter(t=>susceptible(t) && legal(ctx,t,effective,ignore))
    if (ignore || !anchors.length) return anchors
    const close=state.combatants.filter(t=>!t.dead && t.position && !t.srdIsolated &&
        sim.distance(state,actor,t)<=effective.range && srdCanTarget(actor,t,action)).map(templateBody)
    const points=new Map()
    const unit=radius/grid.feet
    for (const t of anchors) {
        const p=body(grid,t)
        for(const x of [0,unit,-unit]) for(const y of [0,unit,-unit]) {
            const position=pointPosition({...p,x:p.x+x,y:p.y+y},grid)
            points.set([position.x,position.y,position.elevation,position.levelId].join("/"),{position})
        }
    }
    let best=[],score=-Infinity
    const visible=new Set(anchors)
    for (const p of strikePlacements(actor,points.values(),grid,world,action.range,unit)) {
        const origin={position:pointPosition(p.center,grid)}
        const hits=[]
        let friendly=0,enemy=0
        for (const t of close) {
            const v=t.target
            if (!intersectsTemplate(t,p,grid.feet) || world && !world.lineOfEffect(origin,v)) continue
            hits.push(v)
            if (visible.has(v)) ++enemy
            else if (v.team===actor.team && susceptible(v)) ++friendly
        }
        if (enemy && enemy-friendly>score) {
            score=enemy-friendly
            best=hits
            ctx.areaCenter=origin.position
        }
    }
    return best
}
