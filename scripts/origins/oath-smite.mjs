import {share} from "./rounding.mjs"
import {applyCondition,attach,has,nearby,save} from "../srd/core.mjs"
import {blockReactions} from "../srd/compulsion.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {gripSize} from "./grip.mjs"
import {difficulty} from "./active-common.mjs"

export function smiteOption(name,t,ranged){
    const kind=t.srd?.kind||t.creatureType
    if(ranged)return "distance"
    if(name==="devotion")return ["undead","fiend"].includes(kind)?"holy":"guard"
    if(name==="breaker")return (kind==="humanoid" || t.immunities?.includes("radiant") || t.resistances?.includes("radiant")) &&
        !t.immunities?.includes("necrotic")?"rot":"wrath"
    if(name==="vengeance")return t.invisible || has(t,"invisible")?"brand":"slow"
    if(name==="heroism")return "prone"
    if(name==="law")return "detain"
    if(name==="arcana")return t.concentration?"disrupt":"stabilize"
}

function protect(ctx,amount){
    const {state,actor:a}=ctx
    if(!amount)return
    let chosen=null,value=0
    for(const t of state.combatants){
        if(a.team!==t.team || t.dead || t.engaged===false || t.tempHP>=amount || t.srdIsolated ||
            t!==a && !nearby(ctx,a,t,30))continue
        const score=(amount-t.tempHP)*(2-t.currentHP/t.maxHP)
        if(score>value){chosen=t;value=score}
    }
    if(chosen)offerTemporaryHP(chosen,amount)
}

export function finishSmite(ctx,t,part){
    const {actor:a,smite:{option},state}=ctx
    if(option==="guard")return protect(ctx,share(a,part?.adjusted??0))
    const action={name:"Божественная кара",tags:["feature"],srd:{originKey:"oath-channel"},
        saveDC:difficulty(a,{ability:"cha"})}
    const n={...ctx,action}
    if(option==="stabilize"){
        const ally=a.concentration?a:state.combatants.find(u=>u.team===a.team && u.concentration && nearby(ctx,a,u,30))
        attach(n,ally??a,{key:"stable-weave",remaining:10})
    }
    if(t.dead || !t.currentHP)return
    if(option==="brand"){
        const e=attach(n,t,{key:"oath-brand",remaining:1,expireOnTarget:true,anchor:t,follows:true,
            zone:{kind:"light",position:{...t.position},radius:5,dimRadius:5,dimOnly:true},
            onDetach:()=>{delete t.oathBranded;state.visibilityDirty=true}})
        if(!e.removed){
            t.oathBranded=true
            state.visibilityDirty=true
        }
    }
    if(option==="slow" || option==="detain"){
        const e=attach(n,t,{key:"oath-slow",remaining:1,speedChange:-10})
        if(option==="detain" && !save(n,t,"wis"))blockReactions(e)
    }
    if(option==="prone" && gripSize(a,t))applyCondition(n,t,"prone")
    if(option==="wrath" && !save(n,t,"wis") && applyCondition(n,t,"frightened"))
        attach(n,t,{key:"oath-wrath",remaining:1,condition:"frightened",expireOnTarget:true})
}
