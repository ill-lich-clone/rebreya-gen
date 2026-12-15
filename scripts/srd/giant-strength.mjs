import {updateSkillBonuses} from "./checks.mjs"
// Only the recognized 2014 equipment and consumables grant these upgrades.
// Resolve their rules once at import. An unrelated +N effect is not a belt.
const gear=new Map([
    ["3TWT5bv3z5zGUZCe",19],["ER75WHewYN04Zp11",21],["ORKf6RRcalrdD6Qp",23],["fCUZ7h8YYrs16UhX",23],
    ["bq9YKwEHLQ7p7ric",25],["NRj0lC3SM03s1YB3",27],["wBYmPQG3nZfD88aP",29]
])
const drinks=new Map([
    ["mhFBTY0egW8AeCHe",21],["4ZiJsDTRA1GgcWKP",23],["TevMHicE3A70AlmP",23],
    ["bEZOY6uvHRweMM56",25],["lAcTZgNtpmks2Mo5",27],["1KMSpOSU0EliUBm2",29]
])
const list=v=>Array.isArray(v)?v:v?.contents ?? (v?.values?[...v.values()]:Object.values(v??{}))
const modifier=value=>Math.floor((value-10)/2)
export const strengthScore=actor=>actor.strength ?? actor.srd?.strength ?? 10+2*(actor.abilityMods.str || 0)

export const hammerGear=id=>id==="3TWT5bv3z5zGUZCe" ? "gloves" : gear.has(id) ? "belt" : null

export function strengthSource(item,id) {
    const consumable=item.type==="consumable"
    const normal=(consumable?drinks:gear).get(id)
    if (!normal) return 0
    for (const effect of list(item.effects)) {
        const change=list(effect.system?.changes ?? effect.changes).find(c=>c.key==="system.abilities.str.value")
        if (!change) continue
        if (effect.disabled || effect.isSuppressed || !consumable && effect.transfer===false ||
            change.type!=="upgrade" && change.mode!==4) return 0
        const value=Number(change.value)
        // The stock frost giant dose in 6.0.6 has the storm giant's effect.
        if (id==="TevMHicE3A70AlmP" && value===29) return normal
        return Number.isInteger(value) && value>0 && value<=30 ? value : 0
    }
    return normal
}

const acceptsDexterity=(actor,tags)=>tags.includes("finesse") ||
    actor.srd?.martialArts && (tags.includes("monkWeapon") || tags.includes("unarmed"))
const usesStrength=(actor,tags)=>tags?.includes("weaponAttack") &&
    (!tags.includes("fixedAttack") || !tags.includes("fixedDamage")) &&
    (tags.includes("str") || tags.includes("dex") && acceptsDexterity(actor,tags))
const switchAbility=(tags,dex)=>dex ? tags.map(t=>t==="str"?"dex":t) :
    tags.includes("dex") ? tags.map(t=>t==="dex"?"str":t) : tags

export function strengthValue({actor,state,sim},value) {
    if (!(value>strengthBeforeLoss(actor))) return 0
    const mod=modifier(Math.max(1,value-(losses.get(actor.abilityMods)?.loss ?? 0)))
    let benefit=0
    for (const a of actor.actions) {
        if (a.type!=="attack" || a.actionSlot!=="action") continue
        const tags=a.attacks?.[0]?.tags ?? a.tags
        if (!usesStrength(actor,tags) || !sim.isActionAvailable(a,state.options,actor)) continue
        const gain=mod-(actor.abilityMods[tags.includes("dex")?"dex":"str"] ?? 0)
        if (gain>0) benefit=Math.max(benefit,Math.min(2,a.attacks.length)*gain)
    }
    return benefit
}

function applyAttacks(actor,mod,remember,objects,lower) {
    const seen=new Set()
    const formula=parts=>parts.map(p=>p.formula).join(" + ")
    const adjust=part=>{
        if (!usesStrength(actor,part.tags)) return part
        const prior=actor.abilityMods[part.tags.includes("dex")?"dex":"str"] ?? 0
        const dex=lower && part.tags.includes("str") && acceptsDexterity(actor,part.tags) && actor.abilityMods.dex>mod
        const next=dex ? actor.abilityMods.dex : mod
        const gain=next-prior
        if (!gain && !dex || gain<0 && (!lower || part.tags.includes("dex"))) return part
        const off=part.tags.includes("offhand") && !actor.srd?.features?.["two-weapon-fighting"]
        const extra=part.tags.includes("fixedDamage") ? 0 : off ? Math.min(0,next)-Math.min(0,prior) : gain
        const damageParts=extra ? part.damageParts.map((p,i)=>i ? p : {...p,formula:"("+p.formula+") "+(extra<0?"- ":"+ ")+Math.abs(extra)}) : part.damageParts
        return {...part,attackBonus:part.attackBonus+(part.tags.includes("fixedAttack")?0:gain),tags:switchAbility(part.tags,dex),
            damageParts,damageFormula:formula(damageParts)}
    }
    const update=a=>{
        if (seen.has(a)) return
        seen.add(a)
        a.components?.forEach(update)
        a.alternatives?.forEach(update)
        if (a.type!=="attack" || !a.attacks?.length) return
        const attacks=a.attacks.map(adjust)
        if (attacks.every((p,i)=>p===a.attacks[i])) return
        const parts=attacks.flatMap(p=>p.damageParts)
        const changes={attacks,damageParts:parts,damageFormula:formula(parts),attackBonus:attacks[0].attackBonus,
            tags:attacks[0]!==a.attacks[0] ? switchAbility(a.tags,attacks[0].tags.includes("dex")) : a.tags}
        if (a.constructor!==Object) changes.averageDamage=new a.constructor({...a,...changes}).averageDamage
        if (remember) remember.push([a,Object.fromEntries(Object.keys(changes).map(k=>[k,a[k]]))])
        Object.assign(a,changes)
    }
    actor.actions.forEach(update)
    if (actor.srdDropped?.size) for (const item of objects ?? [])
        if (item.ownerId===actor.id) item.actions?.forEach(update)
}

// One undo per body. Rebuild from its undrained attacks on every hit, so
// repeated drains never accumulate formula wrappers or round-off errors.
const losses=new WeakMap()
const bodyFor=(owner,mods)=>owner.abilityMods===mods ? owner :
    owner.srdEffects?.find(e=>e.original?.abilityMods===mods)?.original
export const hasStrengthLoss=actor=>losses.has(actor.abilityMods)
export const strengthBeforeLoss=actor=>losses.get(actor.abilityMods)?.base ?? strengthScore(actor)

function applyLoss(body,loss,state,floor,owner) {
    const base=strengthScore(body)
    const undo=setStrength(body,Math.max(floor,base-loss),state,true,owner)
    losses.set(body.abilityMods,{base,loss,undo})
}

export function loseStrength(actor,state,amount) {
    const prior=losses.get(actor.abilityMods)
    prior?.undo()
    applyLoss(actor,(prior?.loss ?? 0)+amount,state,0,actor)
}

export function removeStrengthLoss(actor) {
    losses.get(actor.abilityMods)?.undo()
    losses.delete(actor.abilityMods)
}

export function raiseStrength(actor,value,state,lower=false) {
    if (!lower && !(value>strengthBeforeLoss(actor))) return
    const mods=actor.abilityMods
    const prior=losses.get(mods)
    prior?.undo()
    const undo=setStrength(actor,value,state,lower,actor)
    if (prior) applyLoss(actor,prior.loss,state,1,actor)
    if (!undo) return
    return ()=>{
        const body=bodyFor(actor,mods)
        const current=losses.get(mods)
        current?.undo()
        undo()
        if (current && body) applyLoss(body,current.loss,state,1,actor)
    }
}

function setStrength(actor,value,state,lower,owner) {
    const {abilityMods,saveBonuses}=actor
    const srd=actor.srd ?? {}
    const next=modifier(value)
    const gain=next-(abilityMods.str ?? 0)
    const remember=state ? [] : null
    const previous=actor.strength
    const initial=srd.strength
    const before=abilityMods.str, save=saveBonuses.str, skills=srd.skills
    const check={grappleBonus:srd.grappleBonus,escapeBonus:srd.escapeBonus,investigation:srd.investigation}
    if (gain) {
        applyAttacks(actor,next,remember,state?.srdObjects,lower)
        abilityMods.str=next
        saveBonuses.str=(save ?? before ?? 0)+gain
        // Run copies share the imported skill table until one of them changes.
        if (skills) {
            srd.skills={...skills}
            for (const [key,skill] of Object.entries(skills))
                if (skill.ability==="str") srd.skills[key]={...skill,total:skill.total+gain}
            updateSkillBonuses(srd)
        }
    }
    actor.strength=srd.strength=value
    if (state) return ()=>{
        // The original body may be inside a form when the potion expires.
        const body=bodyFor(owner,abilityMods)
        if (body) body.strength=previous
        abilityMods.str=before
        saveBonuses.str=save
        Object.assign(srd,check,{strength:initial,skills})
        for (const [a,old] of remember) Object.assign(a,old)
    }
}

export function holdHammer(actor,id,document) {
    const raw=document._source?.system?.abilities?.str?.value
    const initial=strengthScore(actor)
    const base=raw>0 ? Math.max(raw,actor.srd.giantBelt ?? 0) : initial
    const value=Math.min(30,base+4)
    actor.srd.hammer={id,base,value}
    raiseStrength(actor,value)
}

// Dropping and recovering this weapon should not append a new adjustment
// to every attack formula on each throw. Reuse the same undo mechanism as
// a temporary Strength potion. Never serialize closures into a snapshot.
const lowered=new WeakMap()
export function syncHammer(state,actor) {
    const hammer=actor.srd?.hammer
    if (!hammer) return
    const away=actor.srdMobilityBlocked || actor.srdDropped?.has(hammer.id)
    const restore=lowered.get(actor)
    if (away && !restore && strengthBeforeLoss(actor)===hammer.value && hammer.value!==hammer.base) {
        const undo=raiseStrength(actor,hammer.base,state,true)
        lowered.set(actor,undo)
    } else if (!away && restore && strengthBeforeLoss(actor)===hammer.base) {
        lowered.delete(actor)
        restore()
    }
}
