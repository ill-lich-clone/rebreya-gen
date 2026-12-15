import {applyCondition,attach,damage,detach,effect,inside,save} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"

const damageTypes=["fire","acid","lightning","cold","","psychic","poison"]
const saves=["dex","dex","dex","con","dex","wis","con"]
const heat=[2,3,4,5,6,8,9,12,15]
const cooling=[1,1,1,2,2,2,3,3,5]

export function importArea(item,product,activities,add,dc){
    const {number:n,id,remaining}=product
    const group=Math.floor((n-154)/9),rank=(n-154)%9+1
    if(group<0 || group>=damageTypes.length)return false
    const a=activities.find(a=>!a.disabled && a.type==="save" && a.activation?.type==="attack")
    if(!a || a.save?.dc?.calculation)return false
    const fixed=Number(a.save?.dc?.formula),radius=Number(a.target?.template?.size)
    if(!Number.isSafeInteger(fixed) || fixed<=0 || fixed>50 || ![5,10,15].includes(radius))return false
    const part=a.damage?.parts?.[0]
    const formula=group===4?"0":part?.custom?.enabled?part.custom.formula:null
    if(group!==4 && !/^\d{1,2}d[46](?:\s*[+-]\s*\d{1,2})?$/i.test(formula??""))return false
    const bomb={group,rank}
    add({id:id+"-"+(a.id??a._id),sourceId:id,sourceName:item.name,sourceUuid:item.uuid,name:item.name,img:item.img,
        type:"save",actionSlot:"action",isAoE:true,areaSize:radius,aoeShape:"sphere",targetCount:20,range:60,
        damageFormula:formula,damageType:damageTypes[group],saveDC:Math.max(fixed,dc||0),saveAbility:saves[group],
        tags:group===4?[]:["saveHalf"],srd:{alchemy:n,bomb,...group===5&&{fearValue:Math.min(4,Math.ceil(rank/2))}},
        costs:[{key:"quantity:"+id,label:item.name,cost:1,remaining}]})
    return true
}

function glue(ctx,t){
    if(t.glued || t.dead)return
    const e=t.glued=attach(ctx,t,{key:"alchemical-glue",remaining:10,escape:true,
        onDetach(){if(t.glued===e)delete t.glued}})
}
export function glueField(ctx,position){
    const {actor,state,action}=ctx
    const zone={kind:"difficultTerrain",position,radius:action.areaSize,blockedByWalls:true}
    const key="sticky-field-"+(state.srdSerial??0)
    const field=attach(ctx,actor,{key,remaining:10,zone,occupants:new Set(),triggered:new Map(),rule:{when:"start"},glue:true})
    for(const a of state.combatants)if(!a.dead && inside(state,field,a)){
        field.occupants.add(a.id)
        field.triggered.set(a.id,state.srdTurn??0)
    }
}
export function glueSave(ctx,field){
    const {actor:t,state}=ctx
    const turn=state.srdTurn??0
    if(field.triggered.get(t.id)===turn)return
    field.triggered.set(t.id,turn)
    const next={...ctx,actor:field.actor,action:field.action,saveOrigin:{position:field.zone.position}}
    if(!t.glued && !save(next,t,"dex"))glue(next,t)
}

export function areaEffect(ctx,t,failed,position){
    if(t.dead)return
    const {group,rank}=ctx.action.srd.bomb
    if(group===2){
        const value=failed?2:1
        if((t.shocked?.value??0)>value)return
        const e=t.shocked=attach(ctx,t,{key:"alchemical-shock",value,remaining:1,expireEnd:true,
            onDetach(){if(t.shocked===e)delete t.shocked}})
        return
    }
    if(!failed)return
    switch(group){
        case 0:{
            const amount=heat[rank-1]
            if((t.fadingFlame?.amount??0)<amount)
                t.fadingFlame={amount,loss:cooling[rank-1],source:ctx.actor.id,dc:10+ctx.actor.proficiencyBonus}
            break
        }
        case 1:{
            if(!(t.srd?.armored || t.srd?.naturalArmor || t.srd?.origins?.armor?.natural))return
            const taken=Math.min(rank>=7?2:1,5-(t.armorCorrosion??0))
            if(taken>0){t.AC-=taken;t.armorCorrosion=(t.armorCorrosion??0)+taken}
            break
        }
        case 3:attach(ctx,t,{key:"alchemical-chill",remaining:1,expireOnTarget:true,speedChange:-5*Math.ceil(rank/2)});break
        case 4:glue(ctx,t);break
        case 5:
            if(applyCondition(ctx,t,"frightened")){
                const e=attach(ctx,t,{key:"alchemical-fear",condition:"frightened",remaining:1,expireOnTarget:true})
                const c=t.conditions.find(c=>c.id==="frightened" && c.sourceActionId===ctx.action.id)
                if(c && position)c.fearPoint={position,id:e.id}
            }
            break
        case 6:t.nausea=Math.max(t.nausea||0,Math.ceil(rank/3))
    }
}
export function fadingDamage(ctx){
    const t=ctx.actor,fire=t.fadingFlame
    const actor=ctx.state.combatants.find(a=>a.id===fire.source)??t
    const action={id:"alchemical-flame",name:"Затихающий огонь",tags:[],srd:{secondary:true}}
    const amount=fire.amount
    fire.amount-=fire.loss
    if(fire.amount<=0)delete t.fadingFlame
    damage({...ctx,actor,action,roundStats:ctx.roundStats??ctx.sim.createRoundStats(ctx.state)},t,amount,"fire")
}
export function recoverFromMixture(ctx){
    const {actor:a,sim,state}=ctx
    if(a.bonusSpent || a.srdSlowed || !sim.canAct(a))return
    const f=a.fadingFlame
    const treat=f && (!a.nausea || f.amount>=a.currentHP || f.loss>a.nausea)
    const double=treat && f.amount>=a.currentHP && f.loss<f.amount && a.actionSlotsRemaining>0
    if(double)sim.spendTurnAction(a)
    else a.bonusSpent=true
    const dc=treat?f.dc:10+a.nausea
    sim.log(state,a.name+(treat?" — тушит огонь":" — борется с тошнотой"))
    if(check(ctx,a,treat?"wis":"con",dc,treat?{skill:"med"}:{})<dc)return
    if(treat){
        f.amount-=f.loss*(double?2:1)
        if(f.amount<=0)delete a.fadingFlame
    }else if(--a.nausea<=0)delete a.nausea
}
export function weakness(t,parts){
    for(const [id,value] of [["fire",t.fireWeakness?.bonus],["lightning",t.shocked?.value]])if(value){
        const p=parts.find(p=>p.amount>0 && p.type===id)
        if(p)p.amount+=value
    }
}
