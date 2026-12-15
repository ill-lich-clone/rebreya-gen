import {attach,canHear,canSee,detach,effect,kind,mod,releaseGrips,save,srdCanTarget,suspendFields,warded} from "./core.mjs"

export function canPossess(ctx,target) {
    const {actor,state}=ctx
    return kind(target)==="humanoid" && target.currentHP>0 && !target.srdOrder && !target.srdGhostHost &&
        !effect(target,"possessed") && !warded(target) && !target.conditionImmunities?.includes("possessed") &&
        !(target.srdGhostWard?.get(actor.id)>state.round) && canSee(ctx,actor,target)
}

// The ghost can hear or see the turning through its host. Ordinary targeting
// of the missing ghost stays forbidden, even after the host moves.
export function inTurningRange(ctx,target,ignoreRange) {
    const {state,actor,action,sim}=ctx
    const body=target.srdGhostHost?.target ?? target
    return srdCanTarget(actor,body,action) && (ignoreRange || sim.distance(state,actor,body)<=action.range &&
        (canSee(ctx,body,actor) || canHear(ctx,body,actor,action.range)))
}

function remember(ctx,ghost,body) {
    body.srdGhostWard??=new Map()
    body.srdGhostWard.set(ghost.id,ctx.state.round+14400)
}

function basicWeapons(body) {
    const actions=[]
    for (const a of body.actions) {
        if (a.type!=="attack" || a.actionSlot!=="action" || a.disabled || a.components?.length || a.uses || a.recharge ||
            !a.tags.includes("weaponAttack") || a.tags.some(t=>["spell","feature","cantrip","multiattack"].includes(t))) continue
        const hit=a.attacks[0]
        if(!hit || a.tags.includes("unarmed") && body.srd.martialArts) continue
        const simple=tags=>tags.filter(t=>t!=="extraAttack" && t!=="monkWeapon")
        const strike={...hit,tags:simple(hit.tags),attackBonus:hit.attackBonus-body.proficiencyBonus}
        actions.push(new a.constructor({...a,name:hit.name||a.name,tags:simple(a.tags),alternatives:[],
            attacks:[strike],damageFormula:hit.damageFormula,damageParts:hit.damageParts,attackBonus:strike.attackBonus}))
    }
    return actions
}

function emerge(ctx,entry) {
    const {actor:ghost,target:body}=entry
    delete ghost.srdGhostHost
    delete ghost.srdIsolated
    delete body.srdPossessed
    remember(ctx,ghost,body)
    if (ghost.dead) return
    ghost.position={...body.position}
    // Prefer a neighbouring space even when the dead body no longer
    // occupies a cell. Use normal placement if the ring is completely full.
    const {world,combatants}=ctx.state
    for (const [x,y] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]) {
        const p={...body.position,x:body.position.x+x,y:body.position.y+y}
        const at={position:p,size:ghost.size}
        if (world ? world.distance(body,at)>5 || !world.canPlace(ghost,p,combatants) || !world.lineOfEffect(body,at) :
            combatants.some(c=>c!==ghost && !c.dead && c.position?.x===p.x && c.position.y===p.y)) continue
        ghost.position=p
        break
    }
    ctx.sim.returnToScene(ctx.state,ghost,ctx)
    suspendFields(ctx,ghost,false)
    ctx.sim.emit(ctx.state,"release",ghost,{targetId:body.id,name:entry.action.name})
    ctx.sim.log(ctx.state,ghost.name+" покидает тело "+body.name)
}

export function haunt(ctx,body) {
    const {actor:ghost,sim,state}=ctx
    if (!canPossess(ctx,body)) return
    if (save(ctx,body,"cha")) return remember(ctx,ghost,body)
    if (body.concentration) sim.endConcentration(state,body,{reason:ctx.action.name})
    releaseGrips(ctx,body)
    releaseGrips(ctx,ghost)
    const original={}
    for (const k of ["team","srd","actions","abilityMods","saveBonuses","conditionImmunities","proficiencyBonus",
        "passivePerception","stealth","passiveEffects","riders","abilityGroups"]) original[k]=body[k]
    const entry=attach(ctx,body,{key:"possessed",remaining:Infinity,original,onDetach:emerge})
    ghost.srdGhostHost=body.srdPossessed=entry
    ghost.srdIsolated=true
    ghost.reactionAvailable=body.reactionAvailable=false
    suspendFields(ctx,ghost)
    body.team=ghost.team
    body.abilityMods={...body.abilityMods}
    for (const ability of ["int","wis","cha"]) body.abilityMods[ability]=mod(ghost,ability)
    body.saveBonuses={...body.abilityMods}
    body.conditionImmunities=[...new Set([...body.conditionImmunities,"charmed","frightened"])]
    body.actions=basicWeapons(body)
    body.proficiencyBonus=0
    if (!body.actions.length) body.actions=[sim.unarmedStrike(body)]
    body.passivePerception=10+mod(ghost,"wis")
    body.stealth=mod(body,"dex")
    body.passiveEffects=[]
    body.riders=[]
    body.abilityGroups={actions:body.actions,bonusActions:[],reactions:[],passiveEffects:[],activeEffects:body.activeEffects,hitEffects:[]}
    body.srd={...body.srd,classes:{},features:{},skills:{},poolKeys:{},criticalThreshold:20,evasion:false,
        investigation:mod(ghost,"int"),grappleBonus:mod(body,"str"),escapeBonus:Math.max(mod(body,"str"),mod(body,"dex")),
        martialArts:null,closeRanged:false,languages:ghost.srd.languages,otherLanguages:ghost.srd.otherLanguages,
        intelligence:ghost.srd.intelligence,evil:ghost.srd.evil,unarmedAttacks:[]}
    state.bardRosterSize=undefined
    sim.emit(state,"possess",ghost,{targetId:body.id,name:ctx.action.name})
    sim.log(state,ghost.name+" вселяется в "+body.name)
}

export function keepHost(state,ghost) {
    const body=ghost.srdGhostHost.target
    return body.currentHP>0 && !body.dead && state.combatants.some(c=>c.team!==ghost.team &&
        c.team!=="neutral" && !c.dead && c.engaged!==false && c.currentHP>0 && !c.srdIsolated)
}

export function leaveHost(ctx) {
    const {actor}=ctx
    actor.bonusSpent=true
    actor.actionUses["Выход из тела"]=(actor.actionUses["Выход из тела"]??0)+1
    detach(ctx,actor.srdGhostHost)
}
