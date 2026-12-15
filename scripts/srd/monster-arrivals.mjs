import {attach,canReact,canSee,detach,effect,kind,nearby,takeReaction} from "./core.mjs"
import {arrivalProfile,instantiate} from "./summon-catalog.mjs"
import {bindGroup} from "./summon-control.mjs"
import {findSpaces,fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"
import {enterGroup} from "../combat/summon-turns.mjs"

const ordinary={type:1,feet:5}
const splits=type=>type==="slashing" || type==="lightning"

function halve(body,rank,hp) {
    body.size={width:1,height:1}
    body.srd.sizeRank=rank
    body.baseMaxHP=body.maxHP=body.currentHP=hp
    body.tempHP=0
    body.reactionAvailable=false
}

function siblingSpace(state,source) {
    const grid=state.world?.grid ?? ordinary
    const smaller=Object.assign(Object.create(source),{size:{width:1,height:1}})
    const occupants=state.combatants.map(t=>t===source ? smaller : t)
    const child=Object.assign(Object.create(smaller),{id:null,tokenId:null})
    const free=shapePlacement(state,child,occupants)
    for (const p of rings(grid,source.position,1)) {
        if (p.x===source.position.x && p.y===source.position.y) continue
        if (free(p) && fitsLevel(state,child,p) && state.world?.lineOfEffect(smaller,{position:p})!==false) return p
    }
}

export function splitOoze(ctx,target,parts,amount,type) {
    const {sim,state}=ctx
    const rank=target.srd.sizeRank-1
    if (rank<1 || target.currentHP<10 || target.srdIsolated || !target.position ||
        !canReact(target) || !sim.canAct(target) || !(parts?.length ?
            parts.some(p=>p.amount>0 && splits(p.type)) : amount>0 && splits(type))) return
    const action=target.actions.find(a=>a.srd?.key==="ooze-split" && a.srd.sizes.includes(rank))
    if (!action || !sim.isActionAvailable(action,state.options,target)) return
    const position=siblingSpace(state,target)
    if (!position || !takeReaction(target)) return
    const parentHP=target.currentHP
    const hp=Math.floor(parentHP/2)
    // The new maxima already include Aid. Expiring it later must not
    // subtract the full bonus from one of the newly created halves.
    const aid=effect(target,"aid")
    const splitAid=aid && {caster:aid.actorId,action:aid.action.id,slot:aid.level}
    if (aid) detach(ctx,aid)
    for (const entry of target.srdEffects ?? []) if (entry.hpLoss) detach(ctx,entry)
    const child=target.cloneForRun()
    child.id=null
    child.tokenId=""
    child.position=position
    child.summonProfile=action.srd.split
    child.conditions=[]
    child.activeEffects=[]
    sim.consumeAction(target,action)
    // One branch keeps the original initiative slot, counters and identity.
    // Its sibling joins on the next round without gaining an extra reaction.
    halve(target,rank,hp)
    halve(child,rank,hp)
    sim.emit(state,"action",target,{actionId:action.id,name:action.name})
    enterGroup(sim,state,target,ctx.roller,[child],{key:action.srd.key,slot:rank,action,count:1,split:parentHP,splitAid})
    sim.log(state,target.name+" — "+action.name+" · 2 × "+hp+" хитов")
}

const night="children-of-the-night",raise="create-specter"

export function canCallPack(ctx) {
    const {actor,state}=ctx
    // Artificial darkness and an unlit dungeon do not establish time of day.
    return state.scene?.night===true && !state.scene.globalLight?.sunlight && !effect(actor,night)
}
const die=(state,sides)=>1+Math.min(sides-1,Math.floor(state.summonRng()*sides))
const spawn=(ctx,profile,position)=>{
    const {actor}=ctx
    const t=instantiate(actor.constructor,profile,"",actor.team)
    t.position=position
    t.flying=!t.movement.walk && t.movement.fly>0
    return t
}

function releasePack(ctx,entry) {
    const {actor}=entry
    delete actor.srdNightCall
    for (const t of entry.pack??[]) {
        const command=effect(t,night)
        if (command?.actor===actor) detach(ctx,command)
    }
}

export function callPack(ctx) {
    const {actor,state,action}=ctx
    const type=["swarm-of-bats","swarm-of-rats","wolf"][die(state,state.scene.outdoors===true?3:2)-1]
    const count=type==="wolf"?die(state,6)+die(state,6)+die(state,6):die(state,4)+die(state,4)
    const due=state.round+die(state,4)
    const follow=new action.constructor({id:action.id+"-dismiss",name:"Отпустить зверей",type:"srd",
        actionSlot:"bonus",tags:["feature"],srd:{key:"dismiss-night",follow:true}})
    actor.srdNightCall=attach(ctx,actor,{type,count,due,called:state.round,follow,onDetach:releasePack})
    actor.actions.push(follow)
    ctx.sim.log(state,actor.name+" — "+action.name+" · "+count+" · прибытие в раунде "+due)
}

export function packArrives(ctx) {
    const {state,sim,actor,roller}=ctx
    const entry=actor.srdNightCall
    if (entry.pack || state.round<entry.due) return
    if (actor.dead || actor.srdIsolated || actor.srdBanished) return detach(ctx,entry)
    const {action,count,type}=entry
    const profile=arrivalProfile(type)
    const call={...ctx,action,key:night}
    const points=findSpaces(call,actor,profile)?.(count) ?? []
    if (!points.length) {
        sim.log(state,actor.name+" — нет свободного места для подкрепления")
        return detach(ctx,entry)
    }
    const members=entry.pack=points.map(p=>spawn(call,profile,p))
    enterGroup(sim,state,actor,roller,members,{key:night,slot:0,action,count})
    actor.srdSummonLedger.at(-1).called=entry.called
    bindGroup(call,members,{remaining:Infinity})
}

export function dismissPack(ctx) {
    if (ctx.actor.srdNightCall) detach(ctx,ctx.actor.srdNightCall)
}

function spiritSpace(ctx,t) {
    const profile=arrivalProfile("specter")
    const {state}=ctx
    const grid=state.world?.grid??ordinary
    const shape={team:ctx.actor.team,creatureType:profile.kind,depth:profile.depth,size:{width:1,height:1}}
    const available=shapePlacement(state,shape,state.combatants)
    for(const p of rings(grid,t.position,6)) {
        if (!available(p) || !fitsLevel(state,shape,p)) continue
        shape.position=p
        if (!state.world || state.world.lineOfEffect(t,shape)) return p
    }
}

export function spiritTargets(ctx,ignoreRange) {
    const {actor,state,action}=ctx
    if (actor.srdFollowers?.size>=7 && [...actor.srdFollowers].filter(e=>e.key===raise && !e.target.dead).length>=7) return []
    for (const t of state.combatants) {
        if (!t.dead || !t.srdFatalWound || !t.position || t.disintegrated || t.srdAbsorbed || t.srdAnimated || t.summonedById ||
            t.srdFamiliarOf || t.srdBoundUndeadOf || !t.deathRound || state.round-t.deathRound>10 || kind(t)!=="humanoid" ||
            !canSee(ctx,actor,t) || !ignoreRange && !nearby(ctx,actor,t,action.range)) continue
        const p=spiritSpace(ctx,t)
        if (p) {
            ctx.spiritPoint=p
            return [t]
        }
    }
    return []
}

export function makeSpirit(ctx,body) {
    const {actor,sim,state,roller,action}=ctx
    const position=ctx.spiritPoint ?? spiritSpace(ctx,body)
    if (!position || body.srdAnimated) return
    body.srdAnimated=true
    body.srdSpiritTakenBy=actor.id
    const members=[spawn(ctx,arrivalProfile("specter"),position)]
    enterGroup(sim,state,actor,roller,members,{key:raise,slot:0,action,count:1})
    actor.srdSummonLedger.at(-1).corpse=body.id
    bindGroup(ctx,members,{mental:true,remaining:Infinity})
}
