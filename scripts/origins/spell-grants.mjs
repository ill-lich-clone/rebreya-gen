import {tattoos,loadTattoo} from "./spell-tattoos.mjs"
import {spellStatus} from "./coverage.mjs"
import {engraved,loadGem} from "./spell-gem.mjs"
import {faithSpells} from "./feats/devotions.mjs"
import {configure,limitedCast} from "../heroes/spells.mjs"
import {abilityOptions,proficiency} from "./selection.mjs"
import {additionalSpell} from "./additional-spells.mjs"

const aliases={"tensers-floating-disk":"floating-disk","bigbys-hand":"arcane-hand"}
const magicStats=["int","wis","cha"]
const ids=items=>items.map(i=>({id:i.system.identifier,label:i.name}))
const selectedSpells=(catalog,s)=>{
    if(s.ids)return s.ids.map(id=>catalog.spells.get(id)??additionalSpell(id)).filter(Boolean)
    const lists=s.classes?.length?s.classes.flatMap(key=>catalog.lists.get(key)??[]):catalog.spells.values()
    return [...new Set(lists)].filter(i=>i.system.level===s.level && (!s.ritualOnly || i.system.properties?.includes('ritual')) && (!s.schools?.length || s.schools.includes(i.system.school)))
}
function upcast(item,level){
    const diff=level-item.system.level
    if(!diff || diff<0)return
    for(const a of Object.values(item.system.activities??{})){
        for(const part of a.damage?.parts??[])if(part.scaling?.number)part.number+=diff*part.scaling.number
        if(a.healing?.scaling?.number)a.healing.number+=diff*a.healing.scaling.number
    }
    item.system.level=level
}

function tune(item,grant,level){
    const s=item.system
    if(grant.level)upcast(item,grant.level)
    if(grant.componentless){
        s.properties=(s.properties??[]).filter(k=>!["vocal","somatic","material"].includes(k))
        s.materials={value:"",consumed:false,cost:0,supply:0}
    }
    if(grant.ritualOnly){
        s.activation={type:"minute",value:10}
        for(const a of Object.values(s.activities))a.activation={override:true,type:"minute",value:10}
    }
    if(grant.dc==="12pb")for(const a of Object.values(s.activities))if(a.save)a.save.dc={calculation:"",formula:"12 + @prof"}
    if(grant.concentration===false)s.properties=(s.properties??[]).filter(p=>p!=="concentration")
    if(grant.self){
        s.range={units:"self"}
        s.target={affects:{type:"self",count:"1"},template:{}}
    }
    if(grant.uses){
        limitedCast(item,grant.recovery??"lr",grant.slots===true)
        const base=grant.uses==="pb"?proficiency(level):grant.uses
        s.uses.max=String(base+(grant.boost?.filter(at=>level>=at).length??0))
    } else if(s.level>0 && !grant.slots) {
        s.method=grant.ritualOnly?"ritual":"atwill"
        for(const a of Object.values(s.activities))if(a.consumption)a.consumption.spellSlot=false
    }
}

export function includeExtended(ctx){
    for(const id of ctx.origin?.extended??[]){
        const spellId=aliases[id]??id
        if(ctx.catalog.spells.has(spellId))continue
        const source=additionalSpell(id)
        if(!source){
            ctx.origin.notes.add("Дополнительное заклинание вне доступного списка · "+id)
            continue
        }
        const uuid=source.flags["rebreya-gen"].catalogId
        const prior=ctx.catalog
        if(!ctx.origin.localSpells){
            const local=ctx.origin.localSpells=new Map()
            ctx.catalog={...prior,spells:new Map(prior.spells),get:key=>local.get(key)??prior.get(key)}
        }
        ctx.origin.localSpells.set(uuid,source)
        ctx.catalog.spells.set(id,source)
    }
    for(const [id,alternate] of Object.entries(aliases))if(ctx.origin?.extended?.delete(id))ctx.origin.extended.add(alternate)
}

const spellQuestions=parts=>parts.flatMap(p=>p.spellChoices??(p.spellChoice?[p.spellChoice]:[]))
function selectGrant(ctx,grants,path,name,q,i){
    const pool=selectedSpells(ctx.catalog,q).filter(x=>!grants.some(g=>g.id===x.system.identifier))
    if(!pool.length){
        ctx.origin.notes.add(name+" · в SRD нет доступного заклинания")
        return
    }
    const id=ctx.pick(path+"-spell-"+i,name+" · "+(q.level?"заклинание "+q.level+" круга":"заговор"),ids(pool))
    return {...q,id,answer:path+"-spell-"+i,ability:q.ability??"choose",uses:q.level && !q.ritualOnly?1:0,slots:q.slots??true}
}

// A later feat can require the spell selected in an earlier slot. Ask once,
// before building the next pool, and reuse the same choice for the item.
export function chooseGrantedSpells(ctx,entry){
    const questions=spellQuestions(entry.parts)
    if(!questions.length)return
    const grants=entry.parts.flatMap(p=>p.spells??[]).filter(g=>(g.at??1)<=ctx.level)
    entry.chosenSpells=[]
    for(const [i,q] of questions.entries()){
        const picked=selectGrant(ctx,grants,entry.key,entry.parts[0].name,q,i)
        entry.chosenSpells.push(picked)
        if(picked)grants.push(picked)
    }
}

export function originSpells(ctx,sources,makeId){
    const {actor,level,catalog,pick,origin}=ctx
    for(const {parts,parent,entry,traits} of sources){
        const grants=parts.flatMap(p=>p.spells??[]).filter(g=>(g.at??1)<=level)
        const questions=spellQuestions(parts)
        if(entry)faithSpells(ctx,entry,grants,questions)
        if(entry?.ix===760)engraved(ctx,entry,grants)
        if(entry?.ix===1643)tattoos(ctx,entry,parent,grants)
        const path=entry?.key??origin.id
        for(const [i,q] of questions.entries()){
            const picked=i<(entry?.chosenSpells?.length??0)?entry.chosenSpells[i]:
                selectGrant(ctx,grants,path,parent.name,q,i)
            if(picked)grants.push(picked)
        }
        if(!grants.length)continue
        let chosen=entry?.ability
        for(const [i,g] of grants.entries()){
            const template=catalog.spells.get(aliases[g.id]??g.id)??additionalSpell(g.id)
            if(!template){
                origin.notes.add(parent.name+" · нет данных для "+g.id)
                continue
            }
            if(g.ability==="choose" && !chosen){
                const abilities=parts.find(p=>p.spellAbilities)?.spellAbilities??magicStats
                const scores=Object.fromEntries(abilities.map(id=>[id,actor.system.abilities[id].value]))
                chosen=pick(path+"-casting",parent.name+" · базовая характеристика заклинаний",abilityOptions(abilities,scores))
            }
            const ability=g.ability==="choose"?chosen:g.ability==="hunter"?
                origin.effects.find(e=>e.key==="hunter-base")?.ability??"wis":g.ability
            // Innate disables dnd5e's slot check. The forward Activity alone uses a charge.
            const method=g.slots && template.system.level?(ctx.classId==="warlock"?"pact":"spell"):"innate"
            const part=parts.findIndex(p=>p.spells?.includes(g))
            const owner=traits?.get(origin.spellOwners.get(parts[part]))??parent
            const item=configure(structuredClone(template),owner,method,2,ability)
            delete item.folder
            delete item.ownership
            item._id=makeId(path+"-"+i+"-"+g.id)
            if(entry?.ix===1234 && g.id==="mage-hand"){
                const s=item.system
                s.properties=(s.properties??[]).filter(k=>k!=="vocal" && k!=="somatic")
                if(actor.items.some(i=>i.type==="spell" && i.system.identifier===g.id))s.range={...s.range,value:60,units:"ft"}
                if(origin.effects.some(e=>e.key==="telekinesis"))s.duration={...s.duration,value:10,units:"minute"}
            }
            if(entry?.ix===825 && g.id==="hunters-mark" && origin.effects.some(e=>e.key==="hunter-master")){
                tune(item,{...g,concentration:false},level)
            }else tune(item,g,level)
            if(g.gem)loadGem(item,g.gem)
            if(g.tattoo)loadTattoo(item,g.tattoo)
            ;(item.flags??={})["rebreya-gen"]={...item.flags["rebreya-gen"],origin:{source:origin.source,id:origin.id,role:"spell",parent:parent._id,
                ...owner!==parent&&{trait:owner._id},
                grant:g.id,...part>=0&&{part},...g.at>1&&{at:g.at},...g.answer&&{answer:g.answer},
                ...g.gem&&{gem:g.gem},...g.tattoo&&{tattoo:g.tattoo},slots:!!g.slots,self:!!g.self,mode:g.mode,target:g.target,noSun:g.noSun,...g.concentration===false&&{noConcentration:true}}}
            if(origin.report){
                const info=spellStatus(g.id)
                origin.report.push({name:parent.name+" · "+item.name,status:info?.status??"manual",
                    limits:info?(info.limit?[info.limit]:[]):["У этого заклинания нет обработчика в бою."]})
            }
            actor.items.push(item)
        }
    }
}
