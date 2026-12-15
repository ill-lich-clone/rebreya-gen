import {attach,detach} from "../srd/core.mjs"
import {onFlightEnd} from "../srd/flight.mjs"
import {makeAction,changePart} from "../srd/equipment.mjs"
import {originRule} from "./rules.mjs"
import {self} from "./active-common.mjs"

const id=i=>i.id??i._id

// No template exists for this race. Import only the authored feat on a
// specifically identified sheet, and never guess fangs from the display name.
export function projectFangs(a,items,Action){
    const r=originRule(a,"dhampir-strike")
    if(!r)return
    if(!a.resistances.includes("necrotic"))a.resistances.push("necrotic")
    const source=items.find(i=>id(i)===r.owner)
    const key=source?.flags?.["rebreya-main"]?.choices?.fangs
    const item=items.find(i=>i.type==="weapon" && (key?id(i)===key:i.system?.identifier==="vampiric-bite"))
    if(!item){
        a.warnings.push("Дампирово превращение · укажите предмет клыков на листе.")
        return
    }
    a.actions=a.actions.map(w=>{
        if(w.sourceId!==id(item) || w.type!=="attack" || !w.tags.includes("melee") || !w.attacks?.length)return w
        const tags=w.tags.includes("magicWeapon")?w.tags:[...w.tags,"magicWeapon"]
        return makeAction(Action,w,w.attacks.map(p=>changePart(p,["magicWeapon"],1,1)),{tags,srd:{...w.srd,fangs:true}})
    })
}

const rounds=(a,r)=>a.batRounds??(a.pools[r.resource]??0)*600
export const batForm={
    unlimited:true,variants:()=>["bat","return"],
    data:(a,r,v)=>({name:v==="bat"?"Облик летучей мыши":"Истинный облик"}),
    targets:self,
    allowed:({actor:a,action},r)=>action.srd.originVariant==="return"?!!a.originBat:
        !a.originBat && !a.srdForm && !a.riding && !a.srdHold && rounds(a,r)>0,
    score({actor:a,state,sim}){
        const airborne=state.combatants.some(t=>t.team!==a.team && t.engaged!==false && !t.dead && t.currentHP>0 &&
            t.flying && sim.distance(state,a,t)>5)
        if(a.originBat)return !airborne && !a.flying?3:0
        return airborne && !(a.movement?.fly>0)?6:0
    },
    run(ctx,ts,r){
        const {actor:a}=ctx
        if(a.originBat)return detach(ctx,a.originBat)
        const old={rank:a.srd.sizeRank,size:a.size}
        const entry=a.originBat=attach(ctx,a,{key:"origin-bat",flight:30,remaining:rounds(a,r)})
        a.srd.sizeRank=0
        a.size={width:1,height:1}
        entry.onDetach=()=>{
            a.srd.sizeRank=old.rank
            a.size=old.size
            a.batRounds=Math.max(0,entry.remaining)
            a.pools[r.resource]=Math.ceil(a.batRounds/600)
            delete a.originBat
        }
        onFlightEnd(ctx,entry)
    }
}
