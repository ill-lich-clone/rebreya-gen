import {firearmKinds,rebreyaWeapons,simpleKinds,remainingTraining} from "./weapon-training.mjs"
import {abilityNames} from "./selection.mjs"

const languages = {
    common:"Общий",elvish:"Эльфийский",dwarvish:"Дварфский",halfling:"Полуросликов",gnomish:"Гномий",
    giant:"Великаний",orc:"Орочий",goblin:"Гоблинский",draconic:"Драконий",celestial:"Небесный",
    infernal:"Инфернальный",abyssal:"Бездны",deep:"Глубинная речь",primordial:"Первичный",sylvan:"Сильван",
    undercommon:"Подземный",aquan:"Акван",auran:"Ауран",ignan:"Игнан",terran:"Терран"
}
const instrument={bagpipes:"Волынка",drum:"Барабан",dulcimer:"Цимбалы",flute:"Флейта",horn:"Рожок",lute:"Лютня",
    lyre:"Лира",panflute:"Свирель",shawm:"Шалмей",viol:"Виола"}
const artisan={alchemist:"Алхимик",brewer:"Пивовар",calligrapher:"Каллиграф",carpenter:"Плотник",cartographer:"Картограф",
    cobbler:"Сапожник",cook:"Повар",glassblower:"Стеклодув",jeweler:"Ювелир",leatherworker:"Кожевник",mason:"Каменщик",
    painter:"Художник",potter:"Гончар",smith:"Кузнец",tinker:"Ремонтник",weaver:"Ткач",woodcarver:"Резчик по дереву"}
const vehicles={land:"Наземный",water:"Водный",air:"Воздушный"}
const toolNames={...artisan,...instrument,disg:"Набор для грима",forg:"Набор для фальсификации",herb:"Набор травника",
    navg:"Инструменты навигатора",pois:"Инструменты отравителя",thief:"Воровские инструменты",dice:"Кости",card:"Карты"}
const martial={battleaxe:"Боевой топор",flail:"Цеп",glaive:"Глефа",greataxe:"Секира",greatsword:"Двуручный меч",
    halberd:"Алебарда",lance:"Длинное копьё",longsword:"Длинный меч",maul:"Молот",morningstar:"Моргенштерн",pike:"Пика",
    rapier:"Рапира",scimitar:"Скимитар",shortsword:"Короткий меч",trident:"Трезубец",warpick:"Боевая кирка",
    warhammer:"Боевой молот",whip:"Кнут",blowgun:"Духовая трубка",handcrossbow:"Ручной арбалет",
    heavycrossbow:"Тяжёлый арбалет",longbow:"Длинный лук",net:"Сеть"}
const simple={club:"Дубинка",dagger:"Кинжал",greatclub:"Палица",handaxe:"Ручной топор",javelin:"Метательное копьё",
    lighthammer:"Лёгкий молот",mace:"Булава",quarterstaff:"Боевой посох",sickle:"Серп",spear:"Копьё",
    lightcrossbow:"Лёгкий арбалет",dart:"Дротик",shortbow:"Короткий лук",sling:"Праща"}
const weaponNames={...martial,...simple}
export const groups={
    rogue:"dagger sickle sling dart whip blowgun kastet",brute:"club greatclub mace morningstar warpick",
    polearm:"glaive halberd pike quarterstaff spear lance trident",
    sword:"longsword shortsword greatsword scimitar rapier palash sablya katana estok mech-palacha shamshir",
    hammer:"warhammer maul lighthammer molot-vsadnika dvustoronniy-molot",
    axe:"battleaxe greataxe handaxe dvustoronniy-topor kostyanoy-topor",
    chain:"flail tsepnoy-serp kinzhal-na-tsepi dlinnaya-bulava"
}
export function proficiencyGroups(traits,tools) {
    const w=new Set(traits.weaponProf.value)
    if(w.has("sim") || w.has("mar"))for(const id of Object.keys(rebreyaWeapons))
        if(w.has(simpleKinds.has(id)?"sim":"mar"))w.add(id)
    if(w.has("mar"))for(const id of Object.keys(martial))w.add(id)
    if(w.has("sim"))for(const id of Object.keys(simple))w.add(id)
    for(const [group,ids] of Object.entries(groups))if(ids.split(" ").some(k=>w.has(k)))w.add(group)
    if([...w].some(k=>k in martial))w.add("martial")
    const names=Object.keys(tools).filter(k=>tools[k].value>0)
    if(names.some(k=>k in artisan))names.push("artisan")
    return {weapons:[...w],tools:names}
}

const append=(list,v)=>{if(!list.includes(v))list.push(v)}
const entries=(keys,labels)=>keys.map(id=>({id,label:labels[id]??id}))
const bonus=(entry,amount)=>Math.min(2,(entry?.value||0)+amount)
export function applyGrants(ctx,part,path,entry) {
    const {actor,pick,skillLabels}=ctx
    const {traits,tools,skills,abilities}=actor.system
    function choose(kind,label,keys,labels,amount,canTake,accept,alternatives) {
        for(let i=0;i<amount;i++){
            let available=keys.filter(canTake)
            if(!available.length && alternatives)available=alternatives.filter(canTake)
            if(!available.length){
                ctx.origin.notes.add(part.name+" · нет доступного выбора («"+label+"»)")
                break
            }
            const id=pick(path+"-"+kind+"-"+i,part.name+" · "+label+(amount>1?" "+(i+1):""),entries(available,labels))
            accept(id)
        }
    }
    const skillKeys=Object.keys(skills)
    const skill=(kind,filter,count=1,expert=false)=>{
        const pool=filter??skillKeys
        choose(kind,expert?"Компетентность":"Навык",pool,skillLabels,count,id=>skills[id]?.value===(expert?1:0),
            id=>skills[id].value=expert?2:1,expert?null:skillKeys)
    }
    const canUpgrade=part.upgradeOne?.every(id=>skills[id]?.value>=1)
    for(const id of part.skills??[]){
        if(!skills[id])continue
        if(skills[id].value>0){
            if(!part.upgradeOne)skill("replace-"+id)
        }
        else skills[id].value=1
    }
    if(part.effects?.some(e=>e.key==="gem-eyes"))for(const id of part.skills??[]){
        const roll=skills[id].roll??={}
        roll.bonus=roll.bonus?roll.bonus+" + 1":"1"
    }
    if(part.skillChoice)skill("skill",part.skillChoice.pool,part.skillChoice.count)
    if(part.ix===2246 && ctx.origin.effects.some(e=>e.key==="oath" && e.name==="law"))
        choose("law-skill","Глас закона",["ins","inv","per","itm"],skillLabels,1,id=>skills[id]?.value<2,id=>skills[id].value++)
    for(const id of part.expertise??[])if(skills[id])skills[id].value=2
    for(const id of part.upgradeSkills??[])if(skills[id])skills[id].value=bonus(skills[id],1)
    if(canUpgrade)choose("upgrade","Улучшение",part.upgradeOne,skillLabels,1,id=>skills[id]?.value<2,
        id=>skills[id].value=bonus(skills[id],1))
    if(part.includeTools){
        const known=Object.keys(tools).filter(id=>tools[id].value===1)
        const labels={...skillLabels}
        for(const id of known)labels["tool:"+id]=toolNames[id]??vehicles[id]??id
        choose("expert","Компетентность",[...skillKeys,...known.map(id=>"tool:"+id)],labels,part.expertiseChoice,
            id=>id.startsWith("tool:")?tools[id.slice(5)].value===1:skills[id].value===1,
            id=>{if(id.startsWith("tool:"))tools[id.slice(5)].value=2;else skills[id].value=2})
    }else if(part.ix===2271){
        let usedSkill=false
        const keys=tools.thief?.value===1?[...skillKeys,"thief"]:skillKeys
        choose("expert","Компетентность",keys,{...skillLabels,thief:toolNames.thief},
            part.expertiseChoice+Number(ctx.level>=part.extraExpertiseAt),
            id=>id==="thief"?tools.thief.value===1 && !usedSkill:skills[id].value===1,
            id=>{if(id==="thief")tools.thief.value=2;else skills[id].value=2;usedSkill=true})
    }else if(part.expertiseChoice)skill("expert",null,part.expertiseChoice+Number(ctx.level>=part.extraExpertiseAt),true)
    if(part.expertTools)choose("expert-tool","Компетентность в инструменте",Object.keys(tools),toolNames,
        part.expertTools,id=>tools[id].value===1,id=>tools[id].value=2)
    const grantTool=(id,upgrade=false)=>{
        const tool=tools[id]??={ability:globalThis.CONFIG?.DND5E?.tools?.[id]?.ability??"int",value:0}
        tool.value=upgrade?bonus(tool,1):Math.max(tool.value,1)
    }
    for(const id of part.tools??[])grantTool(id)
    for(const id of part.upgradeTools??[])grantTool(id,true)
    for(const id of part.toolExpertise??[])tools[id].value=2
    const t=part.toolChoice
    if(t){
        const group=t.group==="music"?instrument:t.group==="artisan"?artisan:toolNames
        choose("tool","Инструмент",t.pool??Object.keys(group),toolNames,t.count??t,
            id=>!tools[id]?.value,id=>grantTool(id))
    }
    if(part.instrumentChoice)choose("music","Музыкальный инструмент",Object.keys(instrument),instrument,part.instrumentChoice,
        id=>!tools[id]?.value,id=>grantTool(id))
    if(part.vehicleChoice)choose("vehicle","Транспорт",Object.keys(vehicles),vehicles,
        part.vehicleChoice,id=>!tools[id]?.value,id=>grantTool(id))
    for(const [key,target] of Object.entries({armor:"armorProf",weapons:"weaponProf",languages:"languages",
        resist:"dr",immune:"di",vulnerable:"dv",conditions:"ci"})){
        for(const v of part[key]??[])append(traits[target].value,v)
    }
    const known=traits.languages.value
    if(part.readOnlyLanguage)traits.languages.custom=[traits.languages.custom,part.readOnlyLanguage].filter(Boolean).join(", ")
    if(part.mixedTraining){
        const labels={}
        for(const id of skillKeys)labels["skill:"+id]="Навык · "+(skillLabels[id]??id)
        for(const [id,name] of Object.entries(toolNames))labels["tool:"+id]="Инструмент · "+name
        for(const [id,name] of Object.entries(languages))labels["language:"+id]="Язык · "+name
        choose("training","Владение",Object.keys(labels),labels,part.mixedTraining,key=>{
            const [kind,id]=key.split(":")
            return kind==="skill"?!skills[id].value:kind==="tool"?!tools[id]?.value:!known.includes(id)
        },key=>{
            const [kind,id]=key.split(":")
            if(kind==="skill")skills[id].value=1
            else if(kind==="tool")grantTool(id)
            else known.push(id)
        })
    }
    if(part.kingdomLanguage)ctx.origin.kingdomLanguage=true
    if(part.languageChoice)choose("language","Язык",Object.keys(languages),languages,part.languageChoice,
        id=>!known.includes(id),id=>known.push(id))
    if(part.customTraining){
        const p=traits.weaponProf
        p.custom=[p.custom,part.customTraining].filter(Boolean).join("; ")
    }
    if(part.masterTraining){
        const list=traits.weaponProf.value
        const {regular,special}=remainingTraining(list)
        const modes=[]
        if(regular.length>=part.weaponChoice)modes.push({id:"regular",label:"Четыре простых или воинских"})
        if(ctx.state?.firearm && special.length)modes.push({id:"firearm",label:"Одно огнестрельное"})
        const mode=modes.length>1?pick(path+"-training-type","Мастер оружия · вариант",modes):modes[0]?.id
        if(mode==="firearm")choose("firearm","Владение",special,firearmKinds,1,id=>!list.includes(id),id=>list.push(id))
        if(mode==="regular")choose("weapon","Владение",regular,rebreyaWeapons,part.weaponChoice,
            id=>!list.includes(id),id=>list.push(id))
    }else if(part.weaponChoice){
        const list=traits.weaponProf.value
        choose("weapon","Владение",Object.keys(part.martialOnly?martial:weaponNames),weaponNames,part.weaponChoice,
            id=>!list.includes(id)&&!list.includes(id in martial?"mar":"sim"),id=>list.push(id))
    }
    for(const id of part.saves??[])abilities[id].proficient=1
    if(part.saveChoice)choose("save","Владение спасброском",Object.keys(abilityNames),abilityNames,part.saveChoice,
        id=>abilities[id] && !abilities[id].proficient,id=>abilities[id].proficient=1)
    if(part.saveChosenAbility && entry?.ability in abilityNames)abilities[entry.ability].proficient=1
}
