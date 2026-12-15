import {adamantStrike} from "../origins/defenses.mjs"
import {sharpObjectDice} from "./magic-weapons.mjs"
import {crossShell} from "../scene/ice-shell.mjs"
import {body,nearest,onLevel,squared,wallIntersection} from "../scene/geometry.mjs"
import {intersectsTemplate,pointPosition,templateBody} from "../combat/template-geometry.mjs"
import {attach,canSee,damage,detach,kind,save,syncZones} from "./core.mjs"
import {spellAmount} from "./spell-damage.mjs"
import {saveMultiplier} from "./save-choice.mjs"

const ordinary={type:1,feet:5}

export function stoneSupport(state,target) {
    if (!target.position) return false
    const grid=state.world?.grid ?? ordinary, p=body(grid,target)
    if (state.scene?.material==="stone" || state.world?.landmarks?.some(r=>r.material==="stone" && r.contains(p))) return true
    return state.scene?.walls?.some(w=>w.material==="stone" && !w.door && onLevel(w,p) &&
        Math.sqrt(squared(p,nearest(p,...w.c)))*grid.feet<=5) ||
        state.srdZones?.some(e=>["stoneWall","stoneDeck"].includes(e.zone.kind) && e.zone.sections.some(s=>s.hp>0 &&
            p.levelId===e.zone.position.levelId && Math.sqrt(squared(p,nearest(p,...s.c)))*grid.feet<=5))
}

export function makeSections(ctx,q,vertical) {
    const ice=ctx.key==="wall-of-ice", thin=!ice && !!ctx.action.srd.thinPanels
    const feet=ctx.state.world?.grid.feet ?? 5
    const hp=ice ? 30 : thin ? 90 : 180, height=thin ? 20 : 10
    const start=vertical ? [q.x,q.y-45/feet] : [q.x-45/feet,q.y]
    const point=i=>[start[0]+(vertical?0:i*10/feet),start[1]+(vertical?i*10/feet:0)]
    return Array.from({length:ctx.wallSegments?.length ?? 10},(_,i)=>({
        id:i,c:ctx.wallSegments?.[i] ?? [...point(i),...point(i+1)],hp,maxHP:hp,height,ac:ice?12:15
    }))
}

function movementThrough(ctx,entry,previous) {
    const {actor:t,state}=ctx, z=entry.zone
    if (!t.position) return
    const p=body(state.world?.grid ?? ordinary,t)
    const start=previous.get(t)
    previous.set(t,p)
    if (!start || ctx.movedFeet===0 && !ctx.jump || t.dead || t.srdIsolated || p.levelId!==z.position.levelId ||
        p.levelId!==start.levelId || entry.coldTurn.get(t)===(state.srdTurn ?? 0)) return
    const floor=z.position.elevation ?? 0
    for (const s of z.sections) {
        if (s.hp>0) continue
        if (z.shell) {
            if (!crossShell(z.shell,start,p,true)) return
        } else {
            const at=wallIntersection(start,p,s,true)
            if (at===null) continue
            const h=start.elevation+(p.elevation-start.elevation)*at
            if (h<floor || h>=floor+s.height) continue
        }
        entry.coldTurn.set(t,state.srdTurn ?? 0)
        const cast={...ctx,actor:entry.actor,action:entry.action,key:entry.key,slot:entry.level,
            castSaves:entry.castSaves,castDamage:entry.castDamage}
        const amount=spellAmount(cast,Math.max(5,entry.level-1)+"d6","cold",t)
        damage(cast,t,amount,"cold",saveMultiplier(cast,t,save(cast,t,"con"),"con"))
        break
    }
}

export function placeStructure(ctx,placement) {
    const {state,actor}=ctx, {ice,q,sections}=placement
    if (ctx.concentrationId && actor.concentration?.id!==ctx.concentrationId) return
    const grid=state.world?.grid ?? ordinary
    const zone=placement.deck ?? (placement.shell ? {position:pointPosition(q,grid),radius:placement.shell.r,sections,shell:placement.shell,kind:"iceWall"} :
        {position:pointPosition(q,grid),radius:55,sections,kind:ice?"iceWall":"stoneWall",
        segment:[...sections[0].c.slice(0,2),...sections.at(-1).c.slice(2)]})
    const entry=attach(ctx,actor,{zone,rule:ctx.rule,remaining:ctx.rule.rounds})
    if (!ice) return entry
    const positions=new WeakMap()
    for (const t of state.combatants) if (t.position) positions.set(t,body(grid,t))
    entry.coldTurn=new WeakMap()
    entry.onPhase=(turn,phase)=>{
        if (phase==="move") movementThrough(turn,entry,positions)
        else if (phase==="start" && turn.actor.position) positions.set(turn.actor,body(grid,turn.actor))
    }
    return entry
}

export function permanentStone(entry) {
    entry.remaining=Infinity
    entry.permanent=true
    if (entry.concentrationId && entry.actor.concentration?.id===entry.concentrationId) entry.actor.concentration=null
    entry.concentrationId=null
}

function contact(ctx,entry,section) {
    const {actor,state}=ctx, grid=state.world.grid
    const a=body(grid,actor)
    const z=entry.zone
    if (a.levelId!==(z.position.levelId ?? grid.defaultLevel)) return
    const p=section.point ?? nearest(a,...section.c)
    const elevation=section.base ?? section.point?.elevation ?? Math.max(z.position.elevation ?? 0,Math.min(a.elevation,(z.position.elevation ?? 0)+section.height))
    const point={...p,levelId:a.levelId,elevation}
    const distance=Math.hypot((p.x-a.x)*grid.feet,(p.y-a.y)*grid.feet,elevation-a.elevation)
    const subject={position:pointPosition(point,grid)}
    if (!state.world.lineOfEffect(actor,subject) || !canSee(ctx,actor,subject)) return
    return {distance,position:subject.position}
}

export function validWeapon(ctx,action) {
    const {actor,state,sim}=ctx
    return action?.type==="attack" && action.actionSlot==="action" && !action.components?.length &&
        !action.tags?.includes("spell") && !action.tags?.includes("creatureOnly") && !actor.srdGlobe &&
        actor.actions.includes(action) && sim.isActionAvailable(action,state.options,actor)
}

export function damageSection(ctx,entry,section,parts,batch=false) {
    const {sim,state,actor}=ctx
    if (entry.removed || section.hp<=0) return
    let total=0
    for (const p of parts) {
        if (p.type==="poison" || p.type==="psychic") continue
        total+=Math.max(0,p.amount)*(p.type==="fire" && entry.key==="wall-of-ice" ? 2 : 1)
    }
    section.hp=Math.max(0,section.hp-total)
    sim.emit(state,"wallDamage",actor,{id:entry.id,section:section.id,total,hp:section.hp})
    if (section.hp>0 || batch) return
    if (entry.key==="wall-of-stone" && entry.zone.sections.every(p=>!p.hp)) detach(ctx,entry)
    else {
        syncZones(state)
        sim.emit(state,"zones",actor)
    }
}

export function attackWall(ctx,{entry,section,action}) {
    const {actor,state,sim,roller}=ctx
    if (!state.world || !actor.actionSlotsRemaining || !sim.canAct(actor) || !validWeapon(ctx,action) ||
        !state.srdZones?.includes(entry) || !entry.zone.sections?.includes(section) || !section.hp) return false
    const impact=contact(ctx,entry,section)
    if (!impact || impact.distance>(action.range || 5)) return false
    return strikeObject(ctx,action,impact,section,damage=>damageSection(ctx,entry,section,damage))
}

export function strikeObject(ctx,action,impact,object,hurt) {
    const {actor,state,sim,roller}=ctx
    const parts=action.attacks?.length ? action.attacks : [action]
    const ac=(object.AC ?? object.ac)+(impact.cover ?? 0)
    for (let i=0;i<parts.length && object.hp>0;i++) {
        if (i && actor.srdSlowed) break
        const part=sim.payWallAttack(actor,action,i>0,state,impact,parts[i])
        if (!part) return i>0
        const adamant=actor.srd?.origins?.rules["cancel-crit"] && state.options.useCriticalHits && adamantStrike(ctx,part)
        const d20=sim.wallAttackRoll(ctx,action,impact,part)
        const roll=d20+(part.attackBonus ?? action.attackBonus)+sim.rollActiveAttackBonus(state,actor,roller).total
        if (d20===1 || d20!==20 && roll<ac) continue
        const critical=(adamant || d20===20) && state.options.useCriticalHits
        const damage=sim.rollDamageParts(roller,part,action,{critical,firstPart:sharpObjectDice(ctx,action,impact)})
        if (critical && d20===20 && damage[0] && action.srd?.natural20) damage[0].amount+=roller.roll(action.srd.natural20)
        hurt(damage)
    }
    return true
}

export function breach(ctx) {
    const {state,actor}=ctx
    if (!state.world || !actor.actionSlotsRemaining || actor.srdGlobe) return false
    let best
    for (const entry of state.srdZones ?? []) {
        if (!entry.zone.sections || entry.zone.kind==="stoneDeck" || entry.actor.team===actor.team) continue
        for (const section of entry.zone.sections) {
            if (!(section.hp>0)) continue
            const distance=contact(ctx,entry,section)?.distance
            if (distance==null || best && distance>best.distance) continue
            for (const action of actor.actions) {
                if (distance>(action.range || 5) || !validWeapon(ctx,action)) continue
                const value=(action.averageDamage || 1)*(entry.key==="wall-of-ice" && action.damageType==="fire" ? 2 : 1)
                if (!best || distance<best.distance || value>best.value) best={entry,section,action,distance,value}
            }
        }
    }
    return best && attackWall(ctx,best)
}

const solids=new Set(["stone","crystal","metal","clay","iron","steel","earth","glass","ceramic","ice","rock","mineral"])
const solidBodies=new Set(["stone-golem","iron-golem","clay-golem","shield-guardian","earth-elemental","animated-armor",
    "animated-flying-sword","gargoyle","ice-mephit","magma-mephit","dust-mephit","magmin"])

export function spellSaveDisadvantage(key,target) {
    if (key==="shatter") return inorganic(target)
    if (key==="blight") return kind(target)==="plant"
    return (key==="sunburst" || key==="sunbeam") && ["undead","ooze"].includes(kind(target))
}

export function inorganic(target) {
    return target.srd?.material ? solids.has(target.srd.material) : solidBodies.has(target.srd?.species)
}

// Resolve every ray against the pre-damage layout. A section that breaks at
// the start of a burst cannot expose an object behind it to the same burst.
export function damageStructures(ctx,parts) {
    const {state,actor,key,areaPlacement:area,sim}=ctx
    if (!state.world || !area || !parts?.length ||
        !["fireball","meteor-swarm","shatter","fire-storm","burning-hands"].includes(key)) return
    const objects=key==="shatter" || key==="meteor-swarm" || key==="fire-storm"
    if (!state.srdZones?.some(e=>e.zone.sections) && !(objects && state.srdObjects?.length)) return
    const grid=state.world.grid, pending=[], props=new Set()
    for (const center of area.centers ?? [area.center]) {
        const shape=center===area.center ? area : {...area,center}
        const origin=center ? {position:pointPosition(center,grid)} : actor
        const p=body(grid,origin)
        const reaches=t=>intersectsTemplate(templateBody(t),shape,grid.feet) && state.world.lineOfEffect(origin,t)
        for (const e of state.srdZones ?? []) {
            if (!e.zone.sections || p.levelId!==(e.zone.position.levelId ?? grid.defaultLevel)) continue
            for (const panel of e.zone.sections) {
                if (!panel.hp) continue
                const bottom=panel.base ?? e.zone.position.elevation ?? 0
                const h=Math.max(bottom,Math.min(bottom+panel.height,p.elevation))
                const pos=pointPosition(panel.point ?? {...nearest(p,...panel.c),levelId:p.levelId,elevation:h},grid)
                if (reaches({position:pos}) && !pending.some(t=>t.panel===panel)) pending.push({e,panel})
            }
        }
        if (objects) for(const item of state.srdObjects ?? []) {
            if (!(item.hp>0) || item.magical || item.srdBanished || item.carried || item.srdGlobe || props.has(item)) continue
            if (reaches(item)) props.add(item)
        }
    }
    let changed=false
    for(const {e,panel} of pending) {
        damageSection(ctx,e,panel,parts,true)
        if (!panel.hp) changed=true
    }
    if (changed) {
        for (const e of [...state.srdZones]) if (e.key==="wall-of-stone" && e.zone.sections?.every(p=>!p.hp)) detach(ctx,e)
        syncZones(state)
        sim.emit(state,"zones",actor)
    }
    for (const item of props) damageProp(ctx,item,parts)
}

export function damageProp(ctx,item,parts) {
    const {state,actor,sim}=ctx
    if (!(item.hp>0) || !state.srdObjects?.includes(item)) return
    const total=parts.reduce((n,p)=>n+(p.type==="psychic" || p.type==="poison" ? 0 : p.amount),0)
    if(item.threshold>total)return
    item.hp=Math.max(0,item.hp-total)
    sim.emit(state,"objectDamage",actor,{id:item.id,hp:item.hp})
    if (!item.hp) {
        state.srdObjects=state.srdObjects.filter(o=>o!==item)
        for (const e of item.srdEffects ?? []) detach(ctx,e)
    }
}
