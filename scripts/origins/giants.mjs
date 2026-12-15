import {saveMultiplier} from "../srd/save-choice.mjs"
import {active,applyCondition,attach,canReact,canSee,damage,detach,effect,has,mod,nearby,push,save,takeReaction} from "../srd/core.mjs"
import {originRule,charged,expend} from "./rules.mjs"
import {control,difficulty,enemies,self} from "./active-common.mjs"
import {resistsDamage} from "../combat/damage-traits.mjs"

const legacy=t=>originRule(t,"giant-legacy")
const variant=ctx=>ctx.action.srd.originVariant
const modes={stone:["charge","throw"],fire:["flash"],storm:["vortex"]}
const dc=t=>12+t.proficiencyBonus
const legacyPower={
    variants:r=>modes[r.tribe]??[],
    resource:(a,r,v)=>v==="throw"?null:r.resource,
    data(a,r,v){
        if(v==="charge")return {name:"Бросок камня • зачаровать",actionSlot:"bonus"}
        if(v==="throw")return {name:"Бросок камня",range:180,saveDC:dc(a),saveAbility:"str"}
        if(v==="vortex")return {name:"Аура водоворота",actionSlot:"bonus",saveDC:dc(a),saveAbility:"str"}
        return {name:"Пылающее воспламенение",range:15,saveDC:dc(a),saveAbility:"dex"}
    },
    allowed(ctx){
        const v=variant(ctx)
        if(v==="charge")return !ctx.actor.originRock && !ctx.actor.srd.handsFull
        if(v==="throw")return !!ctx.actor.originRock
        return true
    },
    targets(ctx,ignore){
        switch(variant(ctx)){
            case "throw":return enemies(ctx,ignore)
            case "flash":return enemies(ctx,ignore).filter(t=>canSee(ctx,t,ctx.actor))
            default:return self(ctx)
        }
    },
    score(ctx,ts){
        switch(variant(ctx)){
            case "throw":return has(ts[0],"prone")?5:8
            case "flash":return ts.reduce((n,t)=>n+(t.immunities.includes("fire")?0:6)+(has(t,"blinded")?0:6),0)
            case "vortex":return 8
            default:return 3
        }
    },
    run(ctx,ts){
        const {actor:a,action,sim,state,roller,roundStats}=ctx
        switch(variant(ctx)){
            case "charge":a.originRock=true;return
            case "throw":{
                const t=ts[0]
                const shot=new action.constructor({id:action.id,name:action.name,type:"attack",attackBonus:a.proficiencyBonus+mod(a,"dex"),
                    tags:["weaponAttack","magicWeapon","rwak","ranged","thrown","dex"],range:180,srd:{normalRange:60},
                    damageType:"bludgeoning",damageFormula:"1d10"})
                a.originRock=false
                if(sim.resolveAttackDamage(state,a,t,shot,roller,roundStats) && !t.dead && !save(ctx,t,"str",dc(a),{knockProne:true}))
                    applyCondition(ctx,t,"prone")
                sim.finishAttackAction(ctx,t)
                return
            }
            case "vortex":{
                const e=attach(ctx,a,{key:"origin-vortex",remaining:1,
                    onDetach(_ctx,entry){state.originVortices.delete(entry)}})
                ;(state.originVortices??=new Set()).add(e)
                return
            }
            default:{
                const n=roller.die(8)+a.proficiencyBonus
                for(const t of ts){
                    const safe=save(ctx,t,"dex",undefined,{half:true})
                    damage(ctx,t,n,"fire",saveMultiplier(ctx,t,safe,"dex"))
                    if(!safe)control(ctx,t,"blinded")
                }
                sim.finishAttackAction(ctx,ts[0])
            }
        }
    }
}
export const giantPowers={"giant-legacy":legacyPower}

export function vortexTurn(ctx){
    const {state,actor:t}=ctx
    for(const entry of state.originVortices){
        const {actor,action}=entry
        if(!active(ctx,actor)){detach(ctx,entry);continue}
        if(actor.team===t.team || !nearby(ctx,t,actor,10) || state.world?.lineOfEffect?.(actor,t)===false)continue
        const next={...ctx,actor,action}
        if(!save(next,t,"str"))attach(next,t,{key:"origin-vortex-slow",remaining:1,expireStartTarget:true})
    }
}
export function bastion(ctx,t){
    if(legacy(t)?.tribe!=="hill" || !active(ctx,t) || !takeReaction(t))return false
    ctx.sim.log(ctx.state,t.name+" — Бастион")
    return true
}
export function retaliate(ctx,t,hit){
    const {actor:foe,roller}=ctx
    if(!active(ctx,t) || !active(ctx,foe) || !canReact(t))return
    const r=originRule(t,"telekinetic-reprisal"),frost=legacy(t)
    const cold=hit.type==="attack" && frost?.tribe==="frost" && charged(t,frost) &&
        canSee(ctx,t,foe) && nearby(ctx,t,foe,30)
    const use=charged(t,r) && nearby(ctx,t,foe,r.range)?r:cold?frost:null
    if(!use || !takeReaction(t) || !expend(t,use))return
    const ice=use===frost
    const action={id:use.owner,name:ice?"Холодное возмездие":"Телекинетическое возмездие",type:"srd",
        tags:[],saveDC:ice?dc(t):difficulty(t,{ability:"class"}),srd:{key:use.key}}
    const next={...ctx,actor:t,action}
    if(save(next,foe,ice?"con":r.save))return
    damage(next,foe,ice?roller.die(8)+t.proficiencyBonus:roller.roll(r.formula),ice?"cold":r.damage)
    if(foe.dead || !foe.currentHP)return
    if(ice)attach(next,foe,{key:"origin-frost-slow",remaining:1,expireOnTarget:true})
    else push(next,foe,r.distance)
}
function escapePoint({sim,state,actor},t){
    const {world}=state,scale=world?.grid.feet??5
    const p=t.position,dest={position:p,size:t.size}
    for(let n=Math.floor(30/scale);n>0;n--){
        let best=null,score=-1
        for(const [x,y] of [[-1,0],[0,-1],[1,0],[0,1],[1,1],[1,-1],[-1,1],[-1,-1]]){
            const point=dest.position={...p,x:p.x+x*n,y:p.y+y*n}
            if(sim.distance(state,t,dest)>30 || world && (!world.canPlace(t,point,state.combatants) || !world.canSee(t,dest)) ||
                !world && state.combatants.some(a=>!a.dead && a.position?.x===point.x && a.position.y===point.y))continue
            const d=sim.distance(state,actor,dest)
            if(d>score){best=point;score=d}
        }
        if(best)return best
    }
}
export function cloudEscape(ctx,details,value){
    const {target:t,action,parts}=details,r=legacy(t)
    if(r?.tribe!=="cloud" || action?.type!=="attack" || !charged(t,r) || !ctx.actor || t===ctx.actor ||
        !canSee(ctx,t,ctx.actor) || !takeReaction(t) || !expend(t,r))return value
    const destination=escapePoint(ctx,t)
    let base=value
    if(ctx.state.options.useResistances!==false){
        if(parts?.length){
            for(const p of parts)if(!p.ignoreResistance && !resistsDamage(t,p.type))
                base-=Math.ceil((p.adjusted??p.amount)/2)
        }else if(!resistsDamage(t,action.damageType))base=Math.floor(value/2)
    }
    if(destination){
        t.position=destination
        ctx.sim.moved(ctx.state,t,ctx.roller,ctx.roundStats,0)
    }
    return Math.max(0,base)
}
