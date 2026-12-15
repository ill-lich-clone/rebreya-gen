import {statusTitles} from "../origins/coverage.mjs"
import {paceLabel} from "./tempo.mjs"
import {body} from "../scene/geometry.mjs"
import {zoneSvg} from "./replay-zones.mjs"
import {ammunitionLabel} from "./replay-labels.mjs"
export {frameLabel} from "./replay-labels.mjs"
import { freePosition } from "./scene-combat.mjs"
import { sceneEncounter } from "./scene-import.mjs"
import { ambientEnabled, createSceneRuntime } from "../scene/scene.mjs"
import { buildHero, heroChoices, loadHeroCatalog, saveHero } from "../heroes/hero-factory.mjs"
import { FoundryActorAdapter } from "../foundry-actor-adapter.mjs"
import { workerLimit } from "./series.mjs"

const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;")
function originReport(profile){
    if(!profile?.report?.length)return ""
    const rows=profile.report.map(({name,status,limits})=>
        `<li><strong>${esc(name)}</strong> · ${esc(statusTitles[status])}${limits?.length?" · "+esc(limits.join(" ")):""}</li>`)
    return `<details data-origin-report><summary>Происхождение и черты · что учитывается</summary><ul>${rows.join("")}</ul></details>`
}
const option=(id,label,value)=>`<option value="${esc(id)}" ${String(value)===String(id)?"selected":""}>${esc(label)}</option>`
const button=(action,label,disabled=false,extra="")=>`<button type="button" class="ttg-button ttg-button--secondary" data-action="${action}" ${extra} ${disabled?"disabled":""}>${label}</button>`
const list=(rows,value)=>rows.map(row=>option(row.id,row.label,value)).join("")
function sceneConditions(scene) {
    const sunlight=scene.globalLight?.sunlight===true
    const time=sunlight ? false : scene.night??""
    const terrain=scene.outdoors??""
    return `<div class="ttg-scene-line">
        <label title="${sunlight?"Глобальный свет сцены помечен как солнечный. Ночь недоступна.":"Для ночных способностей, в том числе призыва вампира. Источники света остаются прежними."}">
            Время суток <select data-series="night" ${sunlight?"disabled":""}>
                ${option("","Не указано",time)}${option(false,"День",time)}${option(true,"Ночь",time)}
            </select>
        </label>
        <label title="Влияет на погоду и доступность волков при ночном призыве вампира.">
            Местность <select data-series="outdoors">
                ${option("","Не указано",terrain)}${option(false,"Помещение",terrain)}${option(true,"Под открытым небом",terrain)}
            </select>
        </label>
    </div>`
}

function layout(fields){
    const race=fields.find(d=>d.id==="race")
    const source=fields.find(d=>d.id==="originSource")
    const choices=fields.filter(d=>d!==race && d!==source)
    const kit=choices.find(d=>d.id==="weaponKit")
    const weapon=kit?.options.find(o=>o.id===kit.value)?.label??"Стартовое"
    const title=source?.options.find(o=>o.id===source.value)?.label??"SRD 2014"
    return {race,source,choices,legend:"Герой · "+title,
        summary:"Изменить сборку · "+choices.length+" решений · Оружие — "+weapon}
}

function clearPreview(tools,target){
    const panel=target.closest?.(".ttg-scene")
    for(const selector of ["[data-hero-preview]","[data-origin-report]","[data-origin-notes]"])
        panel?.querySelector(selector)?.remove()
    const build=panel?.querySelector('[data-action="preview-hero"]')
    if(build)build.disabled=false
    const gaps=panel?.querySelector(".ttg-scene-gaps")
    if(gaps)gaps.outerHTML=tools.renderWarnings()
}

function updateSelect(select,field,prior){
    const old=prior?.options,pool=field.options
    if(old!==pool && (!old || old.length!==pool.length ||
        !pool.every((o,i)=>o.id===old[i].id && o.label===old[i].label)))
        select.innerHTML=list(pool,field.value)
    if(select.value!==field.value)select.value=field.value
}

// Keep the native select, open details and scroll position. A level 20 caster
// can have thousands of options, most of which are independent of this edit.
function updateBuilder(box,previous,fields){
    const grid=box?.querySelector(".ttg-hero-choices")
    if(!grid)return false
    const {race,source,choices,legend,summary}=layout(fields)
    const prior=new Map(previous.map(d=>[d.id,d]))
    for(const d of [race,source]){
        const select=d && box.querySelector('[data-hero-choice="'+d.id+'"]')
        if(!select)return false
        updateSelect(select,d,prior.get(d.id))
    }
    for(const [tag,text] of [["legend",legend],["summary",summary]]){
        const node=box.querySelector(tag)
        if(node.textContent!==text)node.textContent=text
    }
    const top=grid.scrollTop
    const active=new Set(choices.map(d=>d.id))
    const labels=new Map()
    for(const label of Array.from(grid.children)){
        const id=label.lastElementChild.dataset.heroChoice
        if(active.has(id))labels.set(id,label)
        else label.remove()
    }
    for(const [i,d] of choices.entries()){
        let label=labels.get(d.id)
        if(!label){
            label=grid.ownerDocument.createElement("label")
            label.textContent=d.label
            const select=grid.ownerDocument.createElement("select")
            select.dataset.heroChoice=d.id
            label.append(select)
        }else if(label.firstChild.nodeValue!==d.label)label.firstChild.nodeValue=d.label
        updateSelect(label.lastElementChild,d,prior.get(d.id))
        if(grid.children[i]!==label)grid.insertBefore(label,grid.children[i]??null)
    }
    grid.scrollTop=top
    return true
}

let nextHero=0
export class EncounterTools {
    constructor(app) {
        this.app=app
        this.workerCount="auto"
        this.options={classId:"fighter",level:1,choices:{}}
        this.actor=null
        this.descriptors=[]
        this.number=1
    }
    choose(field,value) {
        const opts=this.options={...this.options,choices:{...this.options.choices}}
        this.actor=this.saved=this.preview=null
        if(field==="classId"||field==="level") {
            const custom=["dndsu","rebreya"].includes(opts.choices.originSource)
            if(!custom)opts.choices=field==="level" ? Object.fromEntries(Object.entries(opts.choices)
                .filter(([key])=>key==="race" || key.startsWith("race-") || key==="dragonbornAncestry" || key==="weaponKit")) : {}
            opts[field]=field==="level"?Number(value):value
        } else if(field==="name") opts.name=value
        else {
            const index=this.descriptors.findIndex(row=>row.id===field)
            if(index<0) return
            opts.choices[field]=value
        }
        this.descriptors=heroChoices(this.catalog,opts)
        // Keep explicit choices that remain legal after an earlier selection changed.
        opts.choices=Object.fromEntries(this.descriptors
            .filter(d => opts.choices[d.id] === d.value).map(d => [d.id,d.value]))
    }
    input(target) {
        const {position,index,hero,heroChoice,series}=target.dataset
        if (series==="workers") {
            const value=target.value
            if (this.app.progress.running || String(this.workerCount)===value ||
                value!=="auto" && (!/^\d$/.test(value) || Number(value)>workerLimit())) return
            this.workerCount=value
            this.invalidate()
        }
        else if(series==="run") this.number=Number(target.value)
        else if (series==="night" || series==="outdoors") {
            const {scene,progress}=this.app
            if (!scene || progress.running || series==="night" && scene.globalLight?.sunlight ||
                !["","true","false"].includes(target.value)) return
            const value=target.value===""?undefined:target.value==="true"
            if (value===scene[series]) return
            this.app.scene={...scene,[series]:value}
            this.invalidate()
        }
        else if(position) {
            const c=this.app.combatants[Number(index)]
            const flag=position==="start" || position==="hidden"
            const row=flag?c:c?.position
            const value=flag?target.checked:position==="levelId"?target.value:Number(target.value)
            if(row && row[position]!==value) {
                row[position]=value
                this.invalidate()
            }
        } else if(hero==="name") {
            if ((this.options.name ?? "")===target.value) return
            this.options={...this.options,name:target.value}
            // Invalidate an in-flight build on the first keystroke. Keep the
            // focused input and the class choices intact while typing.
            if (!this.preview) return
            this.actor=this.saved=this.preview=null
            clearPreview(this,target)
        } else if(hero || heroChoice) {
            const before=this.descriptors,hadPreview=!!this.preview
            this.choose(hero || heroChoice,target.value)
            if(hadPreview)clearPreview(this,target)
            if(!updateBuilder(target.closest?.(".ttg-hero"),before,this.descriptors))this.app.refresh()
        }
    }
    place(c,{scene,combatants}=this.app,world) {
        if (!scene) return
        world??=createSceneRuntime(scene)
        const origin=combatants.find(t=>t.team===c.team && !t.excluded && t!==c && t.position)?.position
        const {x,y,width,height}=scene.bounds
        const p=origin??{x:Math.floor(x+width/2),y:Math.floor(y+height/2),levelId:scene.defaultLevel,elevation:0}
        c.position=freePosition(world,c,p,combatants.filter(t=>!t.excluded))
    }
    invalidate({refreshing=false}={}) {
        const app=this.app
        if(!app.summary && !app.controller && !app.debugLog.length && !app.events.length && !app.progress.completed) return
        this.reset({keepExpanded:true})
        if(refreshing) return
        const results=app.element?.querySelector?.(".ttg-sim-results")
        if(results) results.outerHTML=app.renderResults()
        const title=app.element?.querySelector?.(".ttg-sim__title span")
        if(title) title.textContent="ожидает расчета"
        app.syncProgress()
    }
    reset({keepExpanded=false}={}) {
        const app=this.app
        app.controller?.cancel()
        app.controller=null
        app.summary=null
        app.debugLog=[]
        app.events=[]
        if(!keepExpanded) app.expandedCombatants.clear()
        app.progress={running:false,total:app.simOptions.iterations,completed:0,percent:0}
        app.battleReplayWindow?.updateData({combatants:app.combatants,debugLog:[]})
    }
    replay(which) {
        const {controller}=this.app
        this.showRun(controller.replay(which),controller.replayIndex(which))
    }
    async replayAsync(which,open=false) {
        const app=this.app
        const {controller}=app
        if (!controller) return false
        const run=await controller.replayAsync(which)
        if(!run || app.closing || controller!==app.controller) return false
        this.showRun(run,controller.replayIndex(which),open)
        return true
    }
    showRun(run,index,open=false) {
        const app=this.app
        this.number=index+1
        this.pace=paceLabel(run,index)
        app.debugLog=run.debugLog
        app.events=run.events
        if(open) app.openBattleReplayWindow()
        else app.battleReplayWindow?.updateData(app.replayData())
    }
    async command(action,button) {
        const app=this.app
        if (app.progress.running || this.busy) return
        if(action==="replay-run") {
            if (await this.replayAsync(button.dataset.kind || this.number-1,true)) app.refresh()
            return
        }
        this.busy=true
        try {
            if (action==="import-scene") {
                if (!globalThis.game?.user?.isGM) throw new Error("Загрузить всю сцену может только мастер.")
                const imported=sceneEncounter(globalThis.canvas?.scene)
                const heroes=app.combatants.filter(c=>c.hero)
                if(heroes.length) {
                    const world=createSceneRuntime(imported.scene)
                    for(const h of heroes) {
                        const placed=Object.assign(Object.create(Object.getPrototypeOf(h)),h)
                        this.place(placed,imported,world)
                        imported.combatants.push(placed)
                    }
                }
                app.removedTokens.clear()
                app.scene=imported.scene
                app.combatants=imported.combatants
                app.importWarnings=imported.warnings
                this.reset()
            } else if (action==="leave-scene") {
                app.removedTokens.clear()
                app.scene=null
                app.combatants=app.combatants.filter(c=>c.team!=="neutral")
                app.importWarnings=[]
                this.reset()
            } else if (action==="load-heroes") {
                this.catalog??=await loadHeroCatalog()
                this.choose("classId",this.options.classId)
            } else if(action==="preview-hero") {
                // A compendium request may complete after another choice was made.
                const options=this.options
                const actor=await buildHero(this.catalog,options)
                if(this.options!==options) return
                this.preview=FoundryActorAdapter.fromActor(actor,{team:"party",trial:true})
                this.actor=actor
                this.saved=null
            } else if(action==="add-hero" && this.actor) {
                const c=FoundryActorAdapter.fromActor(this.actor,{team:"party",trial:true})
                c.id=c.baseId="hero-"+(++nextHero)+"-"+Date.now()
                c.hero=true
                this.place(c)
                app.combatants.push(c)
                this.reset()
            } else if(action==="save-hero" && this.actor && !this.saved) {
                const actor=this.actor
                const saved=await saveHero(actor)
                globalThis.ui?.notifications?.info(`Создан персонаж «${saved.name}».`)
                if(this.actor!==actor) return
                this.saved=saved
            }
        } finally {this.busy=false}
        app.refresh()
    }

    renderWarnings() {
        const {scene,combatants}=this.app
        const warnings=new Set(scene?.warnings??[])
        for(const c of [...combatants,this.preview].filter(c=>c&&!c.excluded)) {
            for(const message of c.warnings??[]) warnings.add(`${c.name} · ${message}`)
            for(const row of c.srd?.coverage??[]) if(row.available) {
                if(row.notice) warnings.add(`${c.name} · ${row.name} — ${row.notice}`)
                if(["partial","gap","excluded"].includes(row.status)) warnings.add(`${c.name} · ${row.name} — ${row.reason || "механика учтена частично"}`)
            }
            for(const a of c.actions) if(!a.executable) warnings.add(`${c.name} · ${a.name} — ${a.unsupportedFormula || a.costError || "не разыгрывается"}`)
        }
        return warnings.size?`<details class="ttg-scene-gaps"><summary>Неполное моделирование · ${warnings.size} исключений</summary><ul>${[...warnings].map(w=>"<li>"+esc(w)+"</li>").join("")}</ul></details>`:""
    }
    render() {
        const {scene,progress}=this.app
        const busy=progress.running
        const limit=workerLimit()
        return `<section class="ttg-sim-panel ttg-scene">
            <div class="ttg-scene-line">
                ${globalThis.game?.user?.isGM?button("import-scene",scene?"Обновить снимок":"Вся сцена",busy):""}
                ${scene?button("leave-scene","Без карты",busy):""}
                ${!this.catalog?button("load-heroes","Создать героя · SRD 2014, DnD.su, Ребрея",busy):""}
                <label>Расчёт <select data-series="workers">${option("auto","Авто · до "+limit,this.workerCount)}${option(0,"Без воркеров",this.workerCount)}
                    ${Array.from({length:limit},(_,i)=>option(i+1,"Потоков · "+(i+1),this.workerCount)).join("")}</select></label>
            </div>
            ${scene?`<div><strong>${esc(scene.name)}</strong> · токенов ${scene.tokens.length} · стен ${scene.walls.length} · источников света ${scene.lights.length}
            ${sceneConditions(scene)}
            <p>Снимок не меняет мир. При отсутствии контакта отметьте стартовых врагов. Слух в футах — шаг 10, дверь 15, бой 30, заклинание или сигнал 60. Союзники передают сигнал в свой ход.</p></div>`:""}
            ${this.catalog?this.renderBuilder():""}
            ${this.renderWarnings()}
        </section>`
    }
    renderBuilder() {
        const {classId,level,name}=this.options
        const {race,source,choices,legend,summary}=layout(this.descriptors)
        const c=this.preview
        return `<fieldset class="ttg-hero" ${this.app.progress.running?"disabled":""}>
            <legend>${esc(legend)}</legend>
            <div class="ttg-scene-line">
                <label>Класс<select data-hero="classId">${list(this.catalog.classes,classId)}</select></label>
                ${source?`<label>Источник правил<select data-hero-choice="originSource">${list(source.options,source.value)}</select></label>`:""}
                ${race?`<label>Раса<select data-hero-choice="race">${list(race.options,race.value)}</select></label>`:""}
                <label>Уровень<select data-hero="level">${Array.from({length:20},(_,i)=>option(i+1,i+1,level)).join("")}</select></label>
                <label>Имя<input data-hero="name" type="text" value="${esc(name)}" placeholder="Из сборки"></label>
                ${button("preview-hero","Собрать",!!c)}
            </div>
            <details><summary>${esc(summary)}</summary>
                <div class="ttg-hero-choices">${choices.map(d=>`<label>${esc(d.label)}<select data-hero-choice="${esc(d.id)}">${list(d.options,d.value)}</select></label>`).join("")}</div>
            </details>
            ${originReport(this.actor?.flags?.["rebreya-gen"]?.origin)}
            ${this.actor?.flags?.["rebreya-gen"]?.origin?.notes?.length?`<div data-origin-notes>${this.actor.flags["rebreya-gen"].origin.notes.map(note=>`<div class="ttg-hint">${esc(note)}</div>`).join("")}</div>`:""}
            ${c?`<div data-hero-preview class="ttg-scene-line"><strong>${esc(c.name)}</strong> · КД ${c.AC} · ${c.maxHP} хитов · доступно действий ${c.actions.filter(a=>a.executable).length}
                ${button("add-hero","В группу")}
                ${globalThis.game?.user?.isGM?button("save-hero",this.saved?"Сохранён":"Сохранить в мире",!!this.saved):""}</div>`:""}
        </fieldset>`
    }
    placement(c,index) {
        const scene=this.app.scene
        if(!scene) return ""
        const field=(k,label,type="number")=>`<label>${label}<input data-position="${k}" data-index="${index}" type="${type}"
            ${type==="checkbox"?(c[k]?"checked":""):`step="any" value="${esc(c.position?.[k]??0)}"`}></label>`
        return `<tr class="ttg-placement"><td colspan="10"><div class="ttg-scene-line">
            ${field("x","X")}${field("y","Y")}${field("elevation","Высота, фт")}
            <label>Уровень<select data-position="levelId" data-index="${index}">${scene.levels.map(l=>option(l.id,l.name||l.id,c.position?.levelId)).join("") || option("","Основной","")}</select></label>
            ${field("start","Старт боя","checkbox")}${field("hidden","Скрыт","checkbox")}
            <span>Координаты в клетках</span></div></td></tr>`
    }
    results() {
        const {progress,controller}=this.app
        if(!controller?.completed || progress.running) return ""
        return `<div class="ttg-scene-line">
            <span>${progress.cancelled?"Остановлено · ":""}${esc(controller.seed)} · ${progress.fallback?"резервный расчёт":"потоков "+progress.workers}</span>
            ${button("replay-run","Типичный",false,'data-kind="typical"')}
            ${button("replay-run","Лучший",false,'data-kind="best"')}
            ${button("replay-run","Поражение",!Number.isFinite(controller.stats.loss),'data-kind="loss"')}
            ${Number.isFinite(controller.stats.timeout)?button("replay-run","Лимит раундов",false,'data-kind="timeout"'):""}
            <label title="Номер завершённого прогона. После остановки в доступных номерах возможны пропуски.">№ <input type="number" min="${controller.firstRun??1}" max="${controller.lastRun??controller.iterations}" value="${esc(this.number)}" data-series="run"></label>
            ${button("replay-run","Повторить")}
        </div>
        ${this.app.events?.length && this.pace?`<p class="ttg-muted-line">${esc(this.pace)}</p>`:""}`
    }
}

const imageUrl=src=>/^(?:https?:|(?:[^:?#]+\/)*[^:?#]+\.(?:png|webp|jpg|jpeg|gif)(?:[?#].*)?$)/i.test(src)?esc(src):""
export function sceneFrame(scene,frame) {
    const {x,y,width,height}=scene.bounds
    const level=frame.position?.levelId || scene.defaultLevel
    const names=frame.tokens.some(t=>t.summonedById)?new Map(frame.tokens.map(t=>[t.id,t.name])):null
    const onLevel=item=>!item.levels?.length || item.levels.includes(level)
    const bg=scene.levels.find(l=>l.id===level)?.background || scene.background
    const art=(src,x,y,w,h)=>imageUrl(src)?`<image href="${imageUrl(src)}" x="${+x}" y="${+y}" width="${+w}" height="${+h}" preserveAspectRatio="none"/>`:""
    const light=(l,x,y)=>{
        const mode=frame.flames?.[l.id]
        const color=l.negative ? "#945bd4" : mode==="dim" ? "#cea157" : mode==="bright" ? "#fff5c0" : "#ffe699"
        return `<circle cx="${+x}" cy="${+y}" r=".17" fill="${color}" stroke="#75481e" stroke-width=".03"/>`
    }
    return `<svg data-scene-frame viewBox="${+x} ${+y} ${+width} ${+height}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" style="background:#202633">
        ${art(bg,x,y,width,height)}
        ${scene.tiles.filter(onLevel).filter(t=>!t.hidden).map(t=>art(t.src,t.x,t.y,t.width,t.height)).join("")}
        ${scene.lights.filter(onLevel).filter(l=>!frame.extinguished?.includes(l.id) && ambientEnabled(scene,l,level)).map(l=>light(l,l.x,l.y)).join("")}
        ${(frame.zones??[]).map(z=>zoneSvg(z,scene.grid,level,esc)).join("")}
        ${scene.walls.filter(onLevel).map(w=>{
            const open=frame.doors?.[w.id]??w.ds===1
            const [a,b,c,d]=w.c
            return `<line x1="${+a}" x2="${+c}" y1="${+b}" y2="${+d}" stroke="${w.door?open?"#50e19d":"#ff9a4d":"#b1bccc"}" stroke-width="${w.door?.14:.06}" ${open?'stroke-dasharray=".18 .13"':""}/>`
        }).join("")}
        ${frame.tokens.filter(c=>!c.excluded && c.position && (!c.position.levelId || c.position.levelId===level)).map(c=>{
            const {x:cx,y:cy}=body(scene.grid,c)
            const fill=!c.hp?"#27212e":c.team==="party"?"#076f80":c.team==="enemy"?"#a7353b":"#655975"
            const color=c.id===frame.actorId?"#ffdc67":frame.visible?.includes(c.id)?"#fff":"#717989"
            const lux=({bright:"свет",dim:"сумрак",dark:"тьма",magicalDarkness:"маг. тьма"})[c.illumination]||""
            return `<g transform="translate(${cx} ${cy})" opacity="${c.active?1:.5}"><title>${esc(c.name)} · ${+c.hp} · ${lux}${c.summonedById?" · владелец "+esc(names.get(c.summonedById) || c.summonedById)+" · "+esc(c.profile ?? c.name)+" · инициатива "+Number(c.initiative):""}${c.ammunition?" · "+esc(ammunitionLabel(c)):""}</title>
                <circle r="${Math.min(c.size.width,c.size.height)*.43}" fill="${fill}" stroke="${color}" stroke-width=".07"/>
                <text font-size=".22" fill="white" text-anchor="middle" y="-.05">${esc(c.name.slice(0,6))}</text>
                <text font-size=".18" fill="white" text-anchor="middle" y=".18">${+c.hp}</text>
                <text font-size=".16" fill="white" stroke="#161720" stroke-width=".055" paint-order="stroke" text-anchor="middle" y=".6">${lux}</text></g>`
        }).join("")}
    </svg>`
}
