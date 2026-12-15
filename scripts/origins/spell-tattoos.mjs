import {proficiency} from "./selection.mjs"

const bookList=items=>items.map(i=>({id:i.system.identifier,label:i.name}))
const label=n=>n<=1?40:n<=3?200:2000
const range=level=>Math.min(5,Math.ceil(level/4))

// Two formulas go into a book. Only explicitly prepared consumables are
// playable items. A copy assumes the book, source spell, time and cost exist.
export function tattoos(ctx,entry,parent,grants){
    const {catalog,pick,level}=ctx
    const known=new Map()
    for(const id of ["bard","wizard"])for(const spell of catalog.lists.get(id)??[])
        if(spell.system.level===1)known.set(spell.system.identifier,spell)
    const options=bookList([...known.values()])
    const key=entry.key
    const first=pick(key+"-formula-1","Книга татуировок · первая формула",options)
    const second=pick(key+"-formula-2","Книга татуировок · вторая формула",options.filter(o=>o.id!==first))
    const flag=parent.flags["rebreya-gen"].origin
    flag.formulas=[first,second]
    const count=Number(pick(key+"-worn","Татуировки заклинаний на себе · материалы оплачены",
        Array.from({length:proficiency(level)+1},(_,i)=>({id:String(i),label:i?String(i):"Без подготовки"}))))
    const initial=options.filter(o=>flag.formulas.includes(o.id)).map(o=>({...o,label:o.label+" · 40 зм и опыта"}))
    let available
    for(let n=1;n<=count;n++){
        const title="Татуировка заклинания "+n
        let id=pick(key+"-tattoo-"+n,title,[...initial,{id:"copy",label:"Формула заранее переписана"}])
        if(id==="copy"){
            available??=Array.from(catalog.spells.values()).filter(i=>i.system.level<=range(level) &&
                ![first,second].includes(i.system.identifier)).map(i=>({id:i.system.identifier,
                    label:(i.system.level||"Заговор")+" · "+i.name+" · "+label(i.system.level)+" зм и опыта"}))
            id=pick(key+"-copy-"+n,title+" · переписанная формула",available)
            if(!flag.formulas.includes(id))flag.formulas.push(id)
        }
        grants.push({id,ability:"int",uses:1,tattoo:n})
    }
}
export function tattooStats(level){
    const castMod=level<=2?3:level<=4?4:5
    return {castMod,saveDC:7+2*castMod,attackBonus:2*castMod-1}
}

export function loadTattoo(item,n){
    const s=item.system
    item.name="Татуировка "+n+" · "+item.name
    s.properties=(s.properties??[]).filter(k=>k!=="material")
    s.materials={value:"",consumed:false,cost:0,supply:0}
    s.uses.recovery=[]
    const {castMod,saveDC,attackBonus}=tattooStats(s.level)
    for(const a of Object.values(s.activities??{})){
        if(a.save)a.save.dc={calculation:"",formula:String(saveDC)}
        if(a.attack)Object.assign(a.attack,{flat:true,bonus:String(attackBonus)})
        if(a.healing?.bonus)a.healing.bonus=String(a.healing.bonus).replaceAll("@mod",String(castMod))
        a.consumption={...a.consumption,spellSlot:false,targets:[{type:"itemUses",target:"",value:"1"}]}
    }
}

export function validTattoo(hero,action){
    const {srd:s,spellLevel:level}=action
    if(!hero.srd?.origins?.rules?.["spell-tattoo"] || s.gem || action.consumesSpellSlot || action.requiresSpellSlot ||
        !Number.isInteger(s.tattoo) || s.tattoo<1 || s.tattoo>proficiency(hero.level) ||
        !Number.isInteger(level) || level<0 || level>range(hero.level))return false
    const stats=tattooStats(level),key="uses:"+action.sourceId
    return s.castMod===stats.castMod && action.attackBonus===stats.attackBonus && action.saveDC===stats.saveDC &&
        Array.isArray(action.costs) && action.costs.some(c=>c.key===key && c.cost===1) && [0,1].includes(hero.pools?.[key])
}
