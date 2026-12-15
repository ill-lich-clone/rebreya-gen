import test from "node:test"
import assert from "node:assert/strict"

import {before,after} from "node:test"
import {existsSync} from "node:fs"
import {packDirectory,heroPackMap,readPacks} from "../heroes/srd-fixture.mjs"
import {heroChoices,loadHeroCatalog,buildHero,saveHero} from "../../scripts/heroes/hero-factory.mjs"
import {EncounterTools} from "../../scripts/combat/controls.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"

const run=existsSync(packDirectory)?test:test.skip
const sheet=i=>i.flags?.["rebreya-gen"]
const id=n=>featByHeading.get(n).id
const raceId=key=>rebreyaRaces.find(r=>r.mainId===key).id
const choices=(key,values={})=>key.startsWith("dndsu-")?{originSource:"dndsu",race:key,...values}:
    {originSource:"rebreya",race:raceId(key),...values}
let catalog
class Actor {
    constructor(data){Object.assign(this,structuredClone(data))}
    toObject(){return structuredClone({...this})}
    static async create(data,options){
        assert.ok(options.keepEmbeddedIds && !data._id)
        return new Actor({...data,_id:"independent"})
    }
}
before(async()=>{
    if(!existsSync(packDirectory))return
    globalThis.CONFIG={Actor:{documentClass:Actor}}
    globalThis.game={system:{id:"dnd5e"},user:{isGM:true},packs:heroPackMap(await readPacks())}
    catalog=await loadHeroCatalog()
})
after(()=>{delete globalThis.CONFIG;delete globalThis.game})
const build=(classId,level,values)=>buildHero(catalog,{classId,level,choices:values})
const origins=actor=>actor.items.filter(i=>sheet(i)?.origin)
const flag=i=>sheet(i)?.origin
const find=(a,type)=>a.items.find(i=>i.type===type)
const key=i=>i.system.identifier
const match=(a,id)=>a.items.find(i=>key(i)===id)

run("source visible next to race, switch removes stale branches, level and class changes preserve legal decisions",async()=>{
    const tools=new EncounterTools({progress:{running:false}})
    tools.catalog=catalog
    tools.choose("classId","fighter")
    const options=tools.descriptors.find(d=>d.id==="originSource")?.options
    assert.deepEqual(options?.map(o=>o.id),["srd","dndsu","rebreya"])
    assert.equal(tools.renderBuilder().split("<details>")[0].match(/data-hero-choice="originSource"/g)?.length,1)
    tools.choose("originSource","rebreya")
    tools.choose("race",raceId("гоблины"))
    tools.choose("level",6)
    tools.choose("minor-6",id(2493))
    tools.choose("country","Майтен")
    tools.choose("culture-1",id(2840))
    tools.choose("classId","rogue")
    assert.equal(tools.options.choices["minor-6"],id(2493))
    tools.choose("level",5)
    assert.equal(tools.options.choices.race,raceId("гоблины"))
    assert.equal(tools.options.choices.country,"Майтен")
    assert.equal(tools.options.choices["minor-6"],undefined)
    tools.choose("country","Гудад")
    assert.equal(tools.options.choices["culture-1"],undefined)
    tools.choose("originSource","dndsu")
    tools.choose("race","dndsu-294")
    assert.equal(tools.options.choices.country,undefined)
    assert.ok(!tools.descriptors.some(d=>d.id.startsWith("culture-")))
    assert.ok(tools.renderBuilder().includes("Гоблин · MPMM"))
})
run("documents have stable ids, a single new race, links, disjoint innate spells and independent saved sources",async()=>{
    const item=catalog.spells.get("fire-bolt")
    const input=choices("dndsu-79",{"cantrip-0":item._stats.compendiumSource})
    const hero=await build("wizard",5,input)
    assert.equal(sheet(hero).origin?.id,"dndsu-79")
    const saved=await saveHero(hero)
    assert.deepEqual(saved.items,hero.items)
    assert.equal(saved.items.filter(i=>i.type==="race").length,1)
    const race=find(saved,"race")
    assert.equal(saved.system.details.race,race._id)
    assert.equal(flag(race).source,"dndsu")
    assert.ok(!saved.items.some(i=>key(i)==="tinker"||key(i)==="artificers-lore"))
    const both=saved.items.filter(i=>key(i)==="fire-bolt")
    assert.equal(both.length,2)
    assert.deepEqual(both.map(i=>i.system.method).sort(),["innate","spell"])
    const innate=both.find(i=>flag(i))
    assert.equal(innate.system.ability,"int")
    assert.equal(flag(innate).parent,race._id)
    assert.equal(saved.system.abilities.int.value,18)
    assert.equal(new Set(saved.items.map(i=>i._id)).size,saved.items.length)
    assert.ok(origins(saved).every(i=>/^[a-zA-Z0-9]{16}$/.test(i._id)))
    assert.deepEqual(origins(await build("wizard",5,input)),origins(hero))
    race.system.type.value="fiend"
    assert.equal(find(hero,"race").system.type.value,"humanoid")
})
run("tiefling at 1, 3 and 5 has separate limited casts, no free casting by the old starter race",async()=>{
    const answers=choices("dndsu-86")
    const one=await build("fighter",1,answers), three=await build("fighter",3,answers),five=await build("fighter",5,answers)
    assert.ok(!match(one,"grappler") && !match(one,"hellish-rebuke"))
    assert.deepEqual(one.system.traits.dr.value,["fire"])
    assert.equal(find(one,"race").system.senses.ranges.darkvision,60)
    assert.equal(one.prototypeToken.sight.range,60)
    const spell=match(three,"hellish-rebuke")
    assert.equal(spell.system.level,2)
    assert.equal(spell.system.uses.max,"1")
    assert.equal(spell.system.uses.recovery[0].period,"lr")
    assert.equal(spell.system.ability,"cha")
    const save=Object.values(spell.system.activities).find(a=>a.type==="save")
    assert.equal(save.damage.parts[0].number,3)
    assert.equal(save.consumption.spellSlot,false)
    assert.equal(save.consumption.targets[0].type,"itemUses")
    assert.ok(!match(three,"darkness") && match(five,"darkness"))
})
run("Rebreya ASI replacement, culture, fighting styles and passives are earned before dependent HP and decisions",async()=>{
    const common=choices("гоблины",{country:"Майтен","culture-1":id(2840),"culture-2":id(2840),
        "minor-6":id(2493),"improvement-4":id(1430),"style-1":id(2759)})
    const hero=await build("fighter",6,common)
    const ix=hero.items.map(i=>flag(i)?.featId)
    assert.equal(ix.filter(i=>i===id(2840)).length,2)
    assert.ok([2759,1430,2493].every(n=>ix.includes(id(n))))
    assert.ok(!hero.items.some(i=>i.system.type?.subtype==="fightingStyle"&&!flag(i)))
    const decisions=sheet(hero).hero.choices
    assert.equal(decisions["asi-4-1"],undefined)
    assert.ok(decisions["asi-6-1"])
    assert.equal(hero.system.attributes.hp.bonuses.level,"2")
    const con=Math.floor((hero.system.abilities.con.value-10)/2)
    assert.equal(hero.system.attributes.hp.value,10+6*5+(con+2)*6)
    const rush=origins(hero).find(i=>i.name==="Ярость мелкого")
    assert.equal(rush.system.uses.max,"3")
    assert.equal(rush.system.uses.spent,0)
    assert.equal(rush.system.uses.recovery[0].period,"lr")
    assert.ok(Object.values(hero.system.skills).filter(s=>s.value).length>=6)
})
run("all eligible race defaults build at 1 and 20, class samples carry all ASIs and HP at 1/3/5/6/11/20",async()=>{
    for(const r of [...dndsuRaces,...rebreyaRaces])for(const level of [1,20]){
        const hero=await build(r.classes?.[0]??"fighter",level,choices(r.mainId??r.id,{mythic:"yes"}))
        assert.equal(flag(hero)?.id,r.id,r.name)
        assert.equal(hero.items.filter(i=>i.type==="race").length,1)
        assert.equal(new Set(hero.items.map(i=>i._id)).size,hero.items.length,r.id)
        assert.ok(hero.system.attributes.hp.value>0,r.id)
        assert.equal(hero.system.traits.size,find(hero,"race").system.advancement.genOriginSize001.value.size)
    }
    for(const {id} of catalog.classes)for(const level of [1,3,5,6,11,20]){
        const h=await build(id,level,choices("гоблины"))
        const picks=sheet(h).hero.choices
        const count=[4,8,12,16,19,...id==="fighter"?[6,14]:id==="rogue"?[10]:[]].filter(n=>n<=level).length
        assert.equal(Object.keys(picks).filter(k=>k.startsWith("asi-")).length,2*count,id+" "+level)
        assert.equal(Object.keys(picks).filter(k=>/^minor-\d+$/.test(k)).length,Math.floor(level/3))
    }
})

run("non-SRD grants have 2014 data, resource activities and a real source link without a fake UUID",async()=>{
    const {additionalSpell}=await import("../../scripts/origins/additional-spells.mjs")
    const missing=new Set()
    function visit(p){
        for(const id of [...(p.extendedSpells??[]),...(p.spells??[]).map(s=>s.id)])
            if(!catalog.spells.has(id)&&!["tensers-floating-disk","bigbys-hand"].includes(id))missing.add(id)
        for(const child of [...p.choices??[],...p.options??[],...p.features??[]])visit(child)
    }
    for(const p of [...dndsuRaces,...rebreyaRaces,...featByHeading.values()])visit(p)
    assert.ok(missing.has("dust-devil"))
    assert.ok(missing.has("word-of-radiance"))
    assert.equal(missing.size,30)
    for(const id of missing){
        const item=additionalSpell(id)
        assert.equal(item.system.identifier,id)
        assert.equal(item.system.source.rules,"2014")
        assert.ok(!item._stats?.compendiumSource && !item.flags?.dnd5e?.sourceId)
        assert.match(sheet(item).url,/^https:\/\/dnd\.su\/spells\/\d+-/)
        assert.ok(Object.keys(item.system.activities).length)
    }
    assert.equal(additionalSpell("hex").system.activation.type,"bonus")
    assert.equal(additionalSpell("blade-ward").system.activation.type,"action")
    const linked=additionalSpell("tidal-wave")
    const save=Object.values(linked.system.activities)[0]
    assert.deepEqual(save.save.ability,["dex"])
    assert.equal(save.damage.parts[0].number,4)
    assert.equal(save.damage.parts[0].denomination,8)
})

run("AC survives dnd5e 6 persisted fields, racial flight respects armor and modifiers are earned once",async()=>{
    const w=await build("fighter",5,choices("dndsu-174"))
    const changes=actor=>actor.items.flatMap(i=>i.effects?.filter(e=>e.transfer && !e.disabled)
        .flatMap(e=>e.system?.changes??[])??[]).filter(c=>c.key==="system.attributes.ac.bonus")
    const standard=changes(await build("fighter",5,choices("dndsu-166")))
    assert.equal(changes(w).length,standard.length+1)
    const bonus=changes({items:origins(w)})
    assert.equal(bonus.length,1)
    assert.equal(bonus[0].type,"add")
    assert.equal(Number(bonus[0].value),1)
    assert.equal(Number(w.system.attributes.ac.bonus||0),0)
    const styled=await build("fighter",5,choices("гоблины",{"style-1":id(2759),"background-feat":id(671)}))
    assert.equal(changes(styled).length,1)
    assert.equal(styled.system.attributes.init.bonus,"3")
    const turtle=await build("fighter",4,choices("dndsu-184"))
    assert.equal(turtle.system.attributes.ac.formulas[0].formula,"17")
    assert.ok(!turtle.items.some(i=>i.type==="equipment" && i.system.type.value==="heavy" && i.system.equipped))
    assert.equal(find(await build("wizard",1,choices("dndsu-92")),"race").system.movement.speeds.fly,50)
    assert.ok(!find(await build("fighter",1,choices("dndsu-92")),"race").system.movement.speeds.fly)
})
run("simultaneous copies of a spell, independently castable grants and the extended list survive dnd5e item remapping",async()=>{
    const hexblood=await build("fighter",3,choices("dndsu-192",{"dndsu-192-casting":"cha"}))
    const hex=match(hexblood,"hex")
    assert.equal(hex.system.ability,"cha")
    assert.equal(hex.system.uses.max,"1")
    assert.equal(hex.system.activation.type,"bonus")
    const free=Object.values(hex.system.activities).find(a=>a.type==="forward")
    assert.ok(free && !free.consumption.spellSlot && free.consumption.targets[0].type==="itemUses")
    const mark=await build("cleric",9,choices("dndsu-81",{"dndsu-81-variant":"making"}))
    for(const k of ["conjure-barrage","elemental-weapon","floating-disk"])assert.ok(match(mark,k),k)
    assert.ok(!catalog.spells.has("conjure-barrage"))
    assert.ok(!match(await build("cleric",9,choices("dndsu-83")),"conjure-barrage"))
})
run("fighter subclass style does not stack with a second SRD style and same bonuses from the pack",async()=>{
    const actor=await build("fighter",11,choices("гоблины",{"style-1":id(2759),"style-10":id(2767)}))
    const feats=origins(actor).map(item=>flag(item).featId)
    assert.ok(feats.includes(id(2759)) && feats.includes(id(2767)))
    const known=actor.items.filter(i=>i.system.identifier?.includes("fighting-style") && !flag(i))
    assert.ok(!known.some(i=>i.system.identifier!=="additional-fighting-style" && i.system.identifier!=="fighting-style"),
        known.map(key).join(","))
})
run("campaign languages and attribute penalties have a real source on the character sheet",async()=>{
    const human=await build("wizard",1,choices("люди",{country:"Гудад"}))
    assert.ok(!human.system.traits.languages.value.includes("kingdom"))
    assert.match(human.system.traits.languages.custom,/Гудад/)
    const mythic=await build("fighter",3,choices("нефилимы",{mythic:"yes"}))
    assert.ok(Object.values(find(mythic,"race").system.advancement.genOriginStat001.value.assignments).includes(-2))
})

run("lizardfolk druid can choose both natural skills despite overlapping starter proficiencies",async()=>{
    const doc=await build("druid",1,choices("dndsu-179",{"dndsu-179-0-skill-0":"nat","dndsu-179-0-skill-1":"prc"}))
    const skills=doc.system.skills
    assert.equal(skills.nat.value,1)
    assert.equal(skills.prc.value,1)
    const cls=find(doc,"class")
    const chosen=Object.values(cls.system.advancement).flatMap(a=>a.value?.chosen??[]).filter(id=>id.startsWith("skills:"))
    assert.equal(new Set(["skills:nat","skills:prc",...chosen]).size,4)
    assert.ok(chosen.includes("skills:arc"))
})

run("Распределение стандартного массива открывает допустимые мультиклассовые черты без изменения готовых листов",async()=>{
    const input={"score-order":"custom","score-15":"cha","score-14":"str","score-13":"str","minor-3":id(2240)}
    const prior=await build("bard",3,choices("гоблины"))
    const saved=structuredClone(prior.system.abilities)
    const custom=await build("bard",3,choices("гоблины",input))
    assert.ok(origins(custom).some(i=>flag(i)?.featId===id(2240)))
    const scores=Object.fromEntries(Object.entries(custom.system.abilities).map(([k,v])=>[k,v.value]))
    const asi=find(custom,"race").system.advancement.genOriginStat001.configuration.fixed
    for(const [a,n] of Object.entries(asi))scores[a]-=n
    assert.equal(scores.str,14)
    assert.equal(scores.cha,15)
    assert.deepEqual(Object.values(scores).sort((x,y)=>y-x),[15,14,13,12,10,8])
    assert.deepEqual(prior.system.abilities,saved)
    assert.deepEqual((await build("bard",3,choices("гоблины",{...input,"score-order":"class"}))).system.abilities,saved)
})

run("Таинственный адепт берёт настоящие воззвания SRD, без повторов и без классовых требований у посторонних классов",async()=>{
    const opt={"score-order":"custom","score-15":"cha","minor-3":id(2183),"minor-6":id(2183)}
    const first="minor-3-"+id(2183)+"-invocation",second="minor-6-"+id(2183)+"-invocation"
    const input=choices("гоблины",{...opt,[first]:"devils-sight",[second]:"devils-sight"})
    const question=(classId,level,n)=>heroChoices(catalog,{classId,level,choices:input}).find(d=>d.id===n)
    const pool=question("fighter",6,first)
    assert.ok(pool)
    assert.equal(pool.options.length,11)
    assert.equal(pool.options.find(o=>o.id==="devils-sight").label,"Дьявольский взгляд")
    assert.ok(!pool.options.some(o=>["agonizing-blast","thirsting-blade","chains-of-carceri"].includes(o.id)))
    assert.equal(question("fighter",6,second).options.length,10)
    const actor=await build("fighter",6,input)
    const grants=actor.items.filter(i=>i.system.type?.subtype==="eldritchInvocation")
    assert.equal(grants.length,2)
    assert.equal(new Set(grants.map(key)).size,2)
    assert.ok(grants.every(i=>i.flags.dnd5e.sourceId.startsWith("Compendium.dnd5e.classfeatures.")))
    const warlock=await build("warlock",6,input)
    const all=warlock.items.filter(i=>i.system.type?.subtype==="eldritchInvocation")
    assert.equal(all.length,5)
    assert.equal(new Set(all.map(key)).size,all.length)
    const early=question("warlock",6,first),later=question("warlock",6,second)
    assert.ok(!early.options.some(o=>o.id==="mire-the-mind"))
    assert.ok(later.options.some(o=>o.id==="mire-the-mind") || all.some(o=>key(o)==="mire-the-mind"))
})

run("Сводка объясняет только выбранные черты, их ограничения сохраняются в Item и видны в окне",async()=>{
    const a=await build("fighter",6,choices("гоблины",{"minor-6":id(2501)}))
    const report=flag(a).report
    assert.ok(report?.some(x=>x.name==="Ярость мелкого" && x.status==="combat"))
    const rule=report.find(x=>x.name.startsWith("Мастер кустарник"))
    assert.equal(rule.status,"partial")
    assert.match(rule.limits.join(" "),/20 боеприпасов/)
    assert.match(origins(a).find(i=>flag(i).featId===id(2501)).system.description.value,/20 боеприпасов/)
    assert.ok(origins(a).filter(i=>["feat","race","trait"].includes(flag(i).role)).every(i=>i.system.description.value))
    const tools=new EncounterTools({progress:{running:false}})
    tools.catalog=catalog
    tools.choose("originSource","rebreya")
    tools.actor=a
    report.push({status:"manual",name:"<u>Кто-то</u>",limits:["<b>Подсказка</b>"]})
    const html=tools.renderBuilder()
    assert.match(html,/data-origin-report/)
    assert.match(html,/Частично/)
    assert.match(html,/20 боеприпасов/)
    assert.match(html,/&lt;b&gt;/)
    assert.doesNotMatch(html,/<u>Кто-то|<b>Подсказка/)
    tools.choose("originSource","srd")
    assert.doesNotMatch(tools.renderBuilder(),/data-origin-report/)
})

// Only the fieldset part of the DOM API is needed for editor changes.
// Count option-list replacements separately from changes of the selected value.
function builderDom(tools){
    const {descriptors}=tools
    let bytes=0,rewrites=0
    const children=[]
    const grid={children,scrollTop:150,
        insertBefore(label,next){
            label.remove()
            children.splice(next?children.indexOf(next):children.length,0,label)
        },
        ownerDocument:{createElement(tag){
            return tag==="label"?labelFor():control()
        }}
    }
    const control=(d={})=>({value:d.value,dataset:{heroChoice:d.id},
        closest(selector){return selector===".ttg-hero"?box:scene},
        set innerHTML(html){bytes+=Buffer.byteLength(html);rewrites++;this.html=html}
    })
    const labelFor=d=>({firstChild:{nodeValue:d?.label},lastElementChild:control(d),
        set textContent(text){this.firstChild.nodeValue=text},
        append(node){this.lastElementChild=node},
        remove(){const i=children.indexOf(this);if(i>=0)children.splice(i,1)}
    })
    const fields={".ttg-hero-choices":grid,legend:{},summary:{},'[data-action="preview-hero"]':{disabled:true}}
    for(const d of descriptors){
        if(["originSource","race"].includes(d.id))fields['[data-hero-choice="'+d.id+'"]']=control(d)
        else children.push(labelFor(d))
    }
    const removed=[]
    for(const selector of ["[data-hero-preview]","[data-origin-report]","[data-origin-notes]"])
        fields[selector]={remove(){removed.push(selector)}}
    const box={querySelector:s=>fields[s],closest:()=>scene}
    const scene={querySelector:s=>s===".ttg-hero"?box:fields[s]}
    const field=id=>fields['[data-hero-choice="'+id+'"]']??children.find(c=>c.lastElementChild.dataset.heroChoice===id)?.lastElementChild
    function change(id,value){
        const target=field(id)
        target.value=value
        tools.input(target)
    }
    return {field,change,fields,grid,removed,box,stats:()=>({bytes,rewrites})}
}

run("Настройка героя обновляет зависимые поля на месте, оставляет прокрутку и убирает старую сводку",()=>{
    let renders=0
    const tools=new EncounterTools({progress:{running:false},combatants:[],refresh(){renders++}})
    assert.match(tools.render(),/data-action="load-heroes"[^>]*>[^<]*DnD.su[^<]*Ребрея/)
    tools.catalog=catalog
    tools.choose("classId","wizard")
    tools.choose("level",20)
    const ui=builderDom(tools)
    ui.change("originSource","rebreya")
    assert.equal(renders,0)
    assert.match(ui.field("race").html,/Гоблины/)
    assert.match(ui.fields.legend.textContent,/Ребрея/)
    ui.change("race",raceId("гоблины"))
    const country=ui.field("country")
    const kit=ui.field("weaponKit")
    const old=ui.stats().rewrites
    const previous=new Map(tools.descriptors.map(d=>[d.id,JSON.stringify(d.options.map(o=>[o.id,o.label]))]))
    tools.preview={name:"Уже собран",actions:[]}
    tools.actor={}
    ui.change("country","Майтен")
    assert.equal(ui.grid.scrollTop,150)
    assert.equal(ui.field("country"),country)
    assert.equal(ui.field("weaponKit"),kit)
    // Switching state changes the cultural feats and can affect eligibility
    // in every subsequent feat slot. Compare the exact changed option lists.
    const changed=tools.descriptors.filter(d=>previous.get(d.id)!==JSON.stringify(d.options.map(o=>[o.id,o.label])))
    assert.equal(ui.stats().rewrites-old,changed.length)
    assert.ok(changed.length<tools.descriptors.length/2)
    assert.equal(tools.actor,null)
    assert.ok(ui.removed.includes("[data-origin-report]") && ui.removed.includes("[data-origin-notes]"))
    assert.equal(ui.fields['[data-action="preview-hero"]'].disabled,false)
    ui.change("gmFeats","yes")
    ui.change("minor-3",id(71))
    const subgroup="minor-3-"+id(71)+"-benefits"
    ui.change(subgroup,"aristokratichnost-aristocratic-intrigue")
    assert.ok(ui.field(subgroup+"-aristokratichnost-aristocratic-intrigue-intrigue"))
    ui.change("minor-3","none")
    assert.equal(ui.field(subgroup+"-aristokratichnost-aristocratic-intrigue-intrigue"),undefined)
    ui.change("originSource","dndsu")
    ui.change("race","dndsu-82")
    ui.change("dndsu-82-variant","gem")
    assert.equal(ui.field("country"),undefined)
    assert.ok(ui.field("dndsu-82-variant-gem-color"))
    assert.deepEqual(ui.grid.children.map(c=>c.lastElementChild.dataset.heroChoice),
        tools.descriptors.map(d=>d.id).filter(id=>!["race","originSource"].includes(id)))
    assert.equal(renders,0)
})
run("Смена имени сбрасывает отчёт и примечания неподтверждённого предпросмотра",()=>{
    const tools=new EncounterTools({progress:{running:false},combatants:[]})
    tools.catalog=catalog
    tools.choose("classId","wizard")
    tools.preview={name:"Первый",actions:[]}
    const ui=builderDom(tools)
    tools.input({dataset:{hero:"name"},value:"Другой",closest:()=>ui.box})
    assert.ok(ui.removed.includes("[data-origin-report]") && ui.removed.includes("[data-origin-notes]"))
})

run("Крепкий фиксирует лучшую из двух или трёх костей на листе и сохраняет прошлые уровни",async()=>{
    const {createRng}=await import("../../scripts/combat/random.mjs")
    const prefix="improvement-4-"+id(1430)
    const make=(key,level=12,mode="roll")=>build("fighter",level,choices("гоблины",{
        "improvement-4":id(1430),[prefix+"-tough"]:key,[prefix+"-hit-points"]:mode}))
    const rollTable=a=>Object.values(find(a,"class").system.advancement).find(x=>x.type==="HitPoints").value
    for(const [key,count,bonus] of [["fixed",1,2],["twice",2,1],["thrice",3,0]]){
        const a=await make(key)
        const values=rollTable(a)
        assert.equal(values[1],"max")
        assert.equal(values[3],"avg")
        const mod=Math.floor((a.system.abilities.con.value-10)/2)
        let total=10+mod+12*bonus
        for(let n=2;n<=12;n++){
            const rng=createRng("tough:fighter",n)
            const best=Math.max(...Array.from({length:count},()=>Math.floor(rng()*10)+1))
            const rolled=n>=4 && count>1
            assert.equal(values[n],rolled?best:"avg","уровень "+n+" · "+key)
            total+=Math.max(1,mod+(rolled?best:6))
        }
        assert.equal(a.system.attributes.hp.value,total)
        const earlier=rollTable(await make(key,8))
        for(let n=1;n<=8;n++)assert.equal(values[n],earlier[n])
        assert.deepEqual(rollTable(await saveHero(a)),values)
    }
    const avg=await make("twice",12,"avg")
    assert.equal(rollTable(avg)[5],"avg")
    assert.equal(avg.system.attributes.hp.value,10+6*11+12*(1+Math.floor((avg.system.abilities.con.value-10)/2)))
    const start=await build("fighter",3,choices("гоблины",{"background-feat":id(1430),
        ["background-feat-"+id(1430)+"-tough"]:"thrice"}))
    assert.equal(rollTable(start)[1],"max")
    assert.ok(Number.isInteger(rollTable(start)[2]))
})

run("Гурман из предыстории на четвёртом уровне открывает одно блюдо без автоматической раздачи",async()=>{
    const field="background-feat-"+id(163)+"-meal"
    const get=level=>heroChoices(catalog,{classId:"fighter",level,choices:choices("гоблины",{
        "background-feat":id(163)})}).find(d=>d.id===field)
    assert.equal(get(3),undefined)
    assert.equal(get(4)?.value,"no")
    assert.deepEqual(get(4).options.map(o=>o.id),["no","self","ally"])
})

run("Мастер оружия даёт четыре разных владения или одно огнестрельное при разрешении кампании",async()=>{
    const key="minor-3-"+id(330)+"-0-"
    const opts={"minor-3":id(330)}
    const sheet=extra=>build("wizard",3,choices("гоблины",{...opts,...extra}))
    const selected=["estok","boevaya-kosa","sablya","mnogozaryadnyy-arbalet"]
    const first=await sheet(Object.fromEntries(selected.map((value,i)=>[key+"weapon-"+i,value])))
    for(const base of selected)assert.ok(first.system.traits.weaponProf.value.includes(base),base)
    const gun={[key+"training-type"]:"firearm",[key+"firearm-0"]:"karabin"}
    const off=await sheet(gun),other=await sheet({...gun,firearm:"yes"})
    assert.ok(!off.system.traits.weaponProf.value.includes("karabin"))
    assert.ok(other.system.traits.weaponProf.value.includes("karabin"))
    assert.ok(!other.flags["rebreya-gen"].hero.choices[key+"weapon-0"])
})
