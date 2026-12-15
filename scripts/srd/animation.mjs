import {initialSummonHP} from "../origins/summoner.mjs"
import {objectCategory} from "./size-change.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {body,hitsBody} from "../scene/geometry.mjs"
import {canSee,kind,nearby} from "./core.mjs"
import {instantiate,profileFor} from "./summon-catalog.mjs"
import {fitsLevel,findSpaces} from "./summon-placement.mjs"
import {bindGroup,loseControl,orderFollowers} from "./summon-control.mjs"
import {enterGroup} from "../combat/summon-turns.mjs"

const objects="animate-objects", dead="animate-dead"
export const animated=key=>key===objects || key===dead
const sizes=new Map([
    ["tiny",["Крошечный предмет",1,.5,20,18,8,"1d4+4",4,18]],
    ["sm",["Маленький предмет",1,1,25,16,6,"1d8+2",6,14]],
    ["med",["Средний предмет",2,1,40,13,5,"2d6+1",10,12]],
    ["lg",["Большой предмет",4,2,50,10,6,"2d10+2",14,10]],
    ["huge",["Огромный предмет",8,3,80,10,8,"2d12+4",18,6]]
].map(([kind,[name,cost,cells,hp,AC,bonus,damage,str,dex]],rank)=>[kind,
    {key:"object-"+kind,kind:"construct",rank,name,cost,width:cells,height:cells,depth:cells,hp,AC,bonus,damage,str,dex}]))
const forms=new Map(Array.from(sizes.values(),p=>[p.key,p]))
const sizeOf=item=>sizes.get(objectCategory(item))
export const animationCost=row=>forms.get(row.summonProfile)?.cost ?? 1
export const animationLimit=(key,slot)=>key===objects?10+2*(slot-5):key===dead?1+2*(slot-3):1

export function legalAnimation(row,owner,p) {
    const {summonSource:key,summonSlot:slot}=row
    const data=key===objects?forms.get(row.summonProfile):p
    if (!owner || !Number.isInteger(slot) || slot< (key===objects?5:3) || slot>9 ||
        !data || row.initialHP!==initialSummonHP(owner,row,data) || !Number.isFinite(row.initiative)) return false
    if (key===dead && !["skeleton","zombie"].includes(data.key)) return false
    if (key==="finger-of-death" && (data.key!=="zombie" || slot<7)) return false
    return owner.summoning?.find(a=>a.id===row.summonAction && a.srd.key===key && slot>=a.spellLevel)
}

function makeObject(actor,id,{profile:p,item}) {
    const flying=!item?.legs && !item?.anchored
    const t=new actor.constructor({
        id,name:item?.name || p.name,team:actor.team,maxHP:p.hp,AC:p.AC,depth:p.depth,
        size:{width:p.width,height:p.height},srd:{kind:"construct",intelligence:3,hover:flying,
            sizeRank:p.rank,noBreath:true,abilities:{str:{value:p.str}}},
        strength:p.str,initiativeBonus:(p.dex-10)/2,abilityMods:{str:(p.str-10)/2,dex:(p.dex-10)/2,con:0,int:-4,wis:-4,cha:-5},
        senses:{blindsight:30},sight:{visionMode:"blindness"},flying,anchored:item?.anchored,
        movement:{walk:item?.legs && !item.anchored?30:0,fly:flying?30:0},
        actions:[{id:id+"-slam",type:"attack",name:"Удар",range:5,attackBonus:p.bonus,damageFormula:p.damage,
            damageType:"bludgeoning",tags:["melee","weaponAttack"]}]
    })
    t.summonProfile=p.key
    t.creatureType="construct"
    return t
}

function atSource(ctx,sources,limit) {
    const {state,actor,action}=ctx
    const world=state.world, grid=world?.grid ?? {type:1,feet:5}
    const allowed=new Map(), occupied=[], chosen=[]
    for (const s of sources) {
        const {item,corpse,profile:p}=s
        const cost=p.cost ?? 1
        if (cost>limit) continue
        const origin=item ?? corpse
        if (!origin.position || origin.hidden || origin.excluded || origin.srdBanished || origin.srdIsolated ||
            !nearby(ctx,actor,origin,action.range) || !canSee(ctx,actor,origin) || antimagicAt(state,origin)) continue
        const shape={team:actor.team,creatureType:p.kind,depth:p.depth ?? 1,size:{width:p.width,height:p.height}}
        const position={...origin.position}
        // Scene objects keep a 1×1 marker centred on the tile.
        position.x+=((origin.size?.width ?? 1)-p.width)/2
        position.y+=((origin.size?.height ?? 1)-p.height)/2
        if (world) {
            if (!fitsLevel(state,shape,position)) continue
            if (!allowed.has(p)) allowed.set(p,world.placement(shape,state.combatants))
            if (!allowed.get(p)(position)) continue
        }
        if (state.srdAntimagic?.size && antimagicAt(state,{...shape,position})) continue
        const footprint=body(grid,shape,position)
        if (occupied.some(b=>hitsBody(footprint,footprint,b))) continue
        occupied.push(footprint)
        chosen.push({...s,position})
        limit-=cost
        if (!limit) break
    }
    return chosen
}

function canUse(item) {
    return !item.magical && !item.srdFloating && !item.srdBanished && !item.srdIsolated &&
        !item.srdAnimated && !item.heated && !item.srdEffects?.length && !item.destroyed &&
        (item.hp==null || item.hp>0)
}
function usableCorpse(t) {
    const rank=t.srd?.sizeRank ?? (t.size.width<1?0:t.size.width>1?3:2)
    return t.dead && !t.srdAnimated && !t.summonedById && !t.srdFamiliarOf && !t.disintegrated && !t.srdAbsorbed && kind(t)==="humanoid" &&
        (rank===1 || rank===2)
}

function controlled(ctx) {
    const {state,actor,action}=ctx
    const explicit=action.srd.summonMode==="renew"
    const owned=[]
    for (const t of state.combatants) {
        if (t.team!==actor.team || t.dead || t.srdUncontrolled || kind(t)!=="undead" || t===actor) continue
        const link=t.srdCommand
        if (link ? link.actor!==actor || link.key!==dead || !explicit && link.remaining>600 :
            !explicit || !action.sourceUuid || action.sourceUuid!==t.srd?.summonOrigin ||
            state.combatants.some(o=>o!==actor && o.team===actor.team && o.actions?.some(a=>a.sourceUuid===action.sourceUuid))) continue
        if (nearby(ctx,actor,t,action.range) && canSee(ctx,actor,t) && !antimagicAt(state,t)) owned.push(t)
    }
    return owned.sort((a,b)=>(a.srdCommand?.remaining ?? 0)-(b.srdCommand?.remaining ?? 0))
}

export function planAnimation(ctx,key,slot,anchor) {
    const {actor,state,action}=ctx
    const up=Math.max(0,slot-(key===objects?5:3))
    const limit=animationLimit(key,slot)
    const candidates=[]
    if (key===dead) {
        const mode=action.srd.summonMode
        if (mode && mode!=="renew" && mode!=="raise") return
        if (mode!=="raise") {
            const renew=controlled(ctx).slice(0,4+2*up)
            if (renew.length) return {key,renew}
            if (mode==="renew") return
        }
        for (const corpse of state.combatants) if (usableCorpse(corpse))
            candidates.push({corpse,profile:profileFor("zombie")})
        for (const item of state.srdObjects ?? []) if (item.bones && canUse(item))
            candidates.push({item,profile:profileFor("skeleton")})
    } else {
        for (const item of state.srdObjects ?? []) {
            const profile=sizeOf(item)
            if (profile && canUse(item)) candidates.push({item,profile})
        }
        candidates.sort((a,b)=>a.profile.cost-b.profile.cost)
        if (!state.world && !candidates.length) {
            const profile=sizes.get("tiny")
            const places=findSpaces(ctx,anchor,profile)?.(limit)
            if (places?.length) return {key,sources:places.map(position=>({position,profile})),virtual:true}
        }
    }
    const sources=atSource(ctx,candidates,limit)
    if (sources.length) return {key,sources}
}

function revert({state,excessDamage=0},entry) {
    const {target,item}=entry
    if (!item) return
    if (item.hp>0 && target.fellToZero) {
        item.hp-=excessDamage
        if (item.hp<=0) return
    }
    const p=target.position
    item.position={...p,x:p.x+(target.size.width-item.size.width)/2,y:p.y+(target.size.height-item.size.height)/2}
    state.srdObjects.push(item)
}

const control={remaining:14400,permanent:true,expireOnTarget:true,
    onExpire(ctx,entry) {
        loseControl(ctx,entry)
        entry.remaining=Infinity
    }}

export function resolveAnimation(ctx) {
    const {actor,state,sim,key,summonPlan:{renew,sources,virtual}}=ctx
    if (renew) {
        const imported=[]
        for (const t of renew) {
            if (!t.srdCommand) imported.push(t)
            else Object.assign(t.srdCommand,{remaining:14400,createdTurn:state.srdTurn})
        }
        if (imported.length) {
            for(const t of imported) {
                t.srdBoundUndeadOf=actor.id
                ;(state.boundUndead??=[]).push(t)
            }
            bindGroup(ctx,imported,control)
        }
        else orderFollowers(ctx)
        sim.emit(state,"renew",actor,{count:renew.length})
        return
    }
    const removed=new Set(), items=new Map()
    const members=sources.map((s,i)=>{
        const id=actor.id+"-summon-"+(state.combatants.length+i)
        const npc=key===objects?makeObject(actor,id,s):instantiate(actor.constructor,s.profile,id,actor.team)
        npc.position=s.position
        if (s.corpse) s.corpse.srdAnimated=true
        if (s.item) {
            removed.add(s.item)
            items.set(npc,s.item)
        }
        return npc
    })
    if (removed.size) state.srdObjects=state.srdObjects.filter(o=>!removed.has(o))
    if (virtual) sim.log(state,"Бой без карты. Для оживления доступны крошечные предметы.")
    enterGroup(sim,state,actor,ctx.roller,members,{key,slot:ctx.slot,action:ctx.action,count:members.length})
    bindGroup(ctx,members,key===dead?control:t=>({item:items.get(t),onReturn:revert}))
}

export function raiseSlain(ctx) {
    const {actor,state,sim}=ctx
    const fallen=actor.srdSlain
    delete actor.srdSlain
    const key="finger-of-death"
    for (const {target,action,slot} of fallen) {
        if (!target.dead || target.disintegrated || target.srdAbsorbed || target.srdAnimated || !target.position) continue
        const z=instantiate(actor.constructor,profileFor("zombie"),actor.id+"-zombie-"+state.combatants.length,actor.team)
        z.position={...target.position}
        if (state.world && !state.world.canPlace(z,z.position,state.combatants)) {
            const position=findSpaces({...ctx,actor:target,action:{range:5}},target,profileFor("zombie"))?.(1)[0]
            if (!position) continue
            z.position=position
        }
        target.srdAnimated=true
        enterGroup(sim,state,actor,ctx.roller ?? state.roller,[z],{key,slot,action,count:1})
        bindGroup({...ctx,action,key,slot,concentrationId:null},[z],{remaining:Infinity,permanent:true})
    }
}
