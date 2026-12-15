import {resistsCondition} from "./fear.mjs"
import {pureDamage} from "./aid.mjs"
import {originRule} from "./rules.mjs"
import {moveLinkedZones} from "../srd/enchantments.mjs"
import {active,attach,damage,detach,heal,kind,mod,nearby,save,sizeRank} from "../srd/core.mjs"
import {pauseSize,resize} from "../srd/size-change.mjs"
import {adjustDamageForTraits} from "../combat/damage-traits.mjs"
import {chooseFirst,control,enemies,self} from "./active-common.mjs"
import {hydraAction,hydraOrigin,hydraTargets} from "./hydra.mjs"

const DC=a=>12+a.proficiencyBonus
const variant=ctx=>ctx.action.srd.originVariant
const fire="demon-form",stone="stone-form"
const typeName={lava:"Вулкан",ice:"Арктика",forest:"Лес",desert:"Пустыня",mountain:"Горы",swamp:"Болото"}
const armors={lava:{resistances:["fire"]},ice:{resistances:["cold"]},forest:{immunities:["poison"]},
    swamp:{resistances:["acid"]},mountain:{kind:"stoneskin",resistances:["piercing","slashing","bludgeoning"]}}

// Keep the independent spell adjustment outermost. Either duration may expire first.
export function grow(ctx,e,steps){
    const {actor,state}=ctx
    const spell=pauseSize(actor)
    resize(ctx,e,false,undefined,steps)
    const restore=e.onDetach
    if(spell)resize(ctx,spell,spell.reduced)
    e.onDetach=next=>{
        const other=pauseSize(actor)
        restore(next)
        if(other)resize(next,other,other.reduced)
        if(e.shield)detach(next,e.shield)
        if(e.mode==="lava")state.originMagma.delete(e)
        delete actor.originGrowth
    }
}
function enter(ctx,r){
    const {state,actor}=ctx
    const e=actor.originGrowth=attach(ctx,actor,{key:"origin-"+r.key,mode:r.mode,remaining:10,trait:r,
        activeEffect:armors[r.mode],...r.mode==="ice" && {anchor:actor,follows:true,
            zone:{kind:"difficultTerrain",position:{...actor.position},radius:10,lightlyObscured:true,auraBody:true,size:actor.size,blockedByWalls:true,exceptId:actor.id}}})
    grow(ctx,e,r.key===stone && actor.level>=13?2:1)
    if(e.mode==="ice")moveLinkedZones(ctx)
    if(r.key===fire)actor.demonBlood??=0
    if(r.mode==="lava")(state.originMagma??=new Set()).add(e)
    if(r.mode==="swamp")e.hydra=hydraOrigin(ctx)
    return e
}

function breath(a,name){
    return {name,actionSlot:"bonus",damageFormula:a.proficiencyBonus+"d4",damageType:"fire",saveDC:DC(a),
        saveAbility:"con",tags:["saveHalf"],range:15,aoeShape:"cone",isAoE:true,areaOrigin:"source",
        areaSize:15,aoeAngle:90,targetCount:20}
}

const demon={
    variants:()=>["enter","steam","roar","leave"],
    resource:(a,r,v)=>v==="enter"?r.resource:null,
    data(a,r,v){
        if(v==="enter")return breath(a,"Разжигание ненависти")
        if(v==="steam")return breath(a,"Горячий пар")
        if(v==="leave")return {name:"Прервать превращение",actionSlot:"bonus"}
        if(a.level>=5)return {name:"Звериный рык",saveDC:DC(a),saveAbility:"wis",range:30,srd:{control:"frightened"}}
    },
    allowed(ctx){
        const e=ctx.actor.originGrowth,v=variant(ctx)
        if(v==="enter")return !e
        if(e?.trait.key!==fire)return false
        return v==="steam"?e.dropped===ctx.state.srdTurn:v==="roar"?!e.roared:true
    },
    targets(ctx,ignore){
        const v=variant(ctx)
        if(v==="roar")return enemies(ctx,ignore).filter(t=>!resistsCondition(ctx.actor,t,"frightened"))
        if(v==="leave")return self(ctx)
        const ts=chooseFirst(ctx,ignore)
        return ts.length?ts:v==="enter"?self(ctx):[]
    },
    score(ctx,ts){
        const v=variant(ctx)
        if(v==="leave")return 0
        if(v==="roar")return ts.filter(t=>!hasFear(t)).length*6
        const likely=ts.reduce((n,t)=>n+(t===ctx.actor?0:t.team===ctx.actor.team?-1.5:1),0)
        return (v==="enter"?8:0)+likely*ctx.actor.proficiencyBonus*2
    },
    run(ctx,ts,r){
        const {actor,action,sim,state,roller,roundStats}=ctx,v=variant(ctx)
        if(v==="leave")return detach(ctx,actor.originGrowth)
        if(v==="roar"){
            actor.originGrowth.roared=true
            for(const t of ts)if(!save(ctx,t,"wis"))control(ctx,t,"frightened",{key:"origin-demon-roar",expireOnTarget:true})
            return
        }
        if(v==="enter"){
            enter(ctx,r)
            ts=chooseFirst(ctx,false)
        }
        if(!ts.some(t=>t.team!==actor.team))return
        const parts=sim.rollDamageParts(roller,action,action)
        for(const t of ts)if(!t.dead && t!==actor)sim.resolveSaveDamage(state,actor,t,action,roller,roundStats,parts)
    }
}
const hasFear=t=>t.conditions.some(c=>c.id==="frightened")

export function demonicDamage(ctx,t){
    const {actor,state}=ctx,e=actor.originGrowth
    const turn=state.srdTurn??0
    if(e?.trait.key!==fire || e.hit===turn || actor===t || ctx.environmental)return 0
    const pb=actor.proficiencyBonus
    const n=state.options.useResistances===false?pb:adjustDamageForTraits(pb,"fire",t,true)
    if(n>0)e.hit=turn
    return n
}
export function demonDrop(ctx,t){
    const {actor,state}=ctx,e=actor.originGrowth
    if(e?.trait.key===fire && actor===state.turn?.actor && e.createdTurn!==state.srdTurn)e.dropped=state.srdTurn
    if(actor.demonBlood==null || !t.dead || kind(t)!=="humanoid" || (t.srd?.intelligence??10+2*mod(t,"int"))<4)return
    actor.demonBlood++
    heal(ctx,actor,1)
    if(actor.demonBlood<(originRule(actor,"blood-limit")?.max??12) || !ctx.roller)return
    actor.demonBlood=0
    const action={id:"origin-blood",name:"Демоническое наследие",type:"srd",tags:[],srd:{key:"origin-blood"}}
    const next={...ctx,action}
    if(!save(next,actor,"con",18-mod(actor,"wis")))actor.lostHitDice=(actor.lostHitDice||0)+1
    pureDamage(next,actor,ctx.roller.roll("2d8"),"necrotic")
}

const commands={forest:["roots"],mountain:["shield","shield-attack"],swamp:["bite","acid","bite-attack","acid-attack"]}
const canShield=a=>!a.srd.carriesShield && !a.srd.handsFull && !a.srdHold
function shield(ctx,e){
    const {actor}=ctx
    if(e.shield)return detach(ctx,e.shield)
    const previous=actor.srd.carriesShield
    actor.srd.carriesShield=true
    e.shield=attach(ctx,actor,{key:"origin-tower-shield",remaining:Infinity,activeEffect:{acBonus:2},
        onDetach(){actor.srd.carriesShield=previous;delete e.shield}})
}
const golem={
    variants:r=>typeName[r.mode]?["enter",...commands[r.mode]??[]]:[],
    resource:(a,r,v)=>v==="enter"?r.resource:null,
    data(a,r,v){
        if(v==="enter")return {name:"Гнев каменного гиганта • "+typeName[r.mode],actionSlot:"bonus"}
        if(v==="roots")return {name:"Корни",saveDC:DC(a),saveAbility:"str",range:30,srd:{control:"restrained"}}
        const name=v.startsWith("shield")?"Каменный щит":"Болотная гидра • "+(v.startsWith("bite")?"Укус":"Плевок кислоты")
        return {name,range:v.startsWith("bite")?10:30,actionSlot:v.endsWith("-attack")?"action":"bonus"}
    },
    allowed(ctx){
        const {state,actor:a}=ctx,e=a.originGrowth,v=variant(ctx)
        if(v==="enter")return !e && !a.flying && !state.world?.waterAt?.(a)?.full && !(a.position?.elevation>0 && !state.world)
        if(e?.trait.key!==stone)return false
        if(v==="roots")return !e.rooted
        if(v.startsWith("shield"))return !!e.shield || canShield(a)
        return !!e.hydra && e.hydraTurn!==state.srdTurn
    },
    targets(ctx,ignore){
        const v=variant(ctx)
        if(v==="enter" || v.startsWith("shield"))return self(ctx)
        if(v!=="roots")return hydraTargets(ctx)
        const group=enemies(ctx,ignore).filter(t=>sizeRank(t)<=4 && !t.conditionImmunities.includes("restrained"))
            .sort((a,b)=>sizeRank(a)-sizeRank(b))
        if(!group.length)return []
        const rank=Math.max(2,sizeRank(group[0]))
        return group.filter(t=>sizeRank(t)<=rank).slice(0,2**(4-rank))
    },
    score(ctx,ts){
        const v=variant(ctx)
        if(v==="enter")return 14
        if(v==="roots")return ts.length*7
        if(v.startsWith("shield"))return ctx.actor.originGrowth.shield?0:v==="shield"?11:4
        return (v.startsWith("bite")?7:3.5)+ctx.actor.proficiencyBonus
    },
    run(ctx,ts,r){
        const {actor,sim}=ctx,e=actor.originGrowth,v=variant(ctx)
        if(v==="enter")return enter(ctx,r)
        if(v==="roots"){
            e.rooted=true
            for(const t of ts)if(!save(ctx,t,"str"))control(ctx,t,"restrained",{key:"origin-roots",expireEnd:true})
            return
        }
        if(v.startsWith("shield"))shield(ctx,e)
        else hydraAction(ctx,ts[0])
        if(v.endsWith("-attack"))sim.finishAttackAction(ctx)
    }
}
export const growth={"demon-form":demon,"stone-form":golem}

export function lavaTurn(ctx){
    const {state,actor:t,roller}=ctx
    if(!roller || !t.currentHP)return
    for(const e of state.originMagma)if(t!==e.actor && !e.actor.dead && nearby(ctx,e.actor,t,5)){
        damage({...ctx,actor:e.actor,action:e.action},t,Math.max(0,roller.die(4)+mod(e.actor,"con")),"fire")
    }
}
export function desertWind(ctx,t){
    const {actor,state}=ctx,e=actor.originGrowth
    if(e?.mode!=="desert" || e.dustTurn===state.srdTurn || !nearby(ctx,actor,t,10) || !active(ctx,actor))return
    e.dustTurn=state.srdTurn
    const next={...ctx,action:e.action}
    if(!save(next,t,"con",DC(actor)))control(next,t,"blinded",{key:"origin-desert",expireEnd:true})
}
