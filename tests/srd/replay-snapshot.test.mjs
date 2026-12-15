import assert from "node:assert/strict"
import test from "node:test"
import {sceneFrame as snapshot} from "../../scripts/combat/replay-snapshot.mjs"
import {frameLabel,sceneFrame} from "../../scripts/combat/controls.mjs"
import {encounter,check} from "./monster-duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"

const origin={x:1,y:2,levelId:"base"}
const light=()=>({kind:"light",position:{...origin},points:[{...origin},{...origin,x:4}],radius:10})
const wall=()=>({kind:"stoneWall",position:{...origin},radius:55,
    sections:[{c:[0,1,2,1],hp:160},{c:[2,1,4,1],hp:0},{c:[4,1,6,1],hp:120}]})
test("stable zones are shared and an in-place change of a point, panel or hidden flag preserves the previous frame",()=>{
    const {state,actor}=verticalScene([])
    const lights=light(),stone=wall()
    state.srdZones=[{actor,key:"dancing-lights",zone:lights},{actor,key:"wall-of-stone",zone:stone}]
    const next=()=>{
        const e={type:"turn"}
        snapshot(state,e,actor)
        state.events.push(e)
        return e
    }
    state.events=[]
    const a=next()
    const b=next()
    assert.equal(a.zones,b.zones)
    assert.ok(Object.isFrozen(a.zones[0].points[0]))
    lights.points[1].x=8
    const c=next()
    assert.equal(a.zones[0].points[1].x,4)
    assert.equal(c.zones[0].points[1].x,8)
    assert.equal(b.zones[1],c.zones[1])
    stone.sections[0].hp=0
    lights.covered=true
    const d=next()
    assert.equal(c.zones[1].sections[0].hp,160)
    assert.equal(c.zones[0].covered,undefined)
    assert.equal(d.zones[1].sections[0].hp,0)
    assert.ok(d.zones[0].covered)
    state.srdZones.splice(0,1)
    assert.equal(next().zones.length,1)
})
check("each missed NPC attack has one stock update in replay and keeps earlier tokens unchanged",async()=>{
    const c=await encounter("Scout","Longbow")
    c.action=c.actor.actions.find(a=>a.components?.[0]?.name==="Longbow")
    c.target.position.x=8
    c.state.options.showDebugRun=true
    c.sim.emit(c.state,"turn",c.actor)
    const start=c.actor.initialAmmo.arrows
    c.attack(1,1)
    const shots=c.state.events.filter(e=>e.type==="shot")
    assert.equal(shots.length,2)
    const stock=e=>e.tokens.find(t=>t.id===c.actor.id).ammunition.arrows
    assert.equal(stock(c.state.events[0]).remaining,start)
    assert.equal(stock(shots[0]).remaining,start-1)
    assert.equal(stock(shots[1]).remaining,start-2)
    assert.match(frameLabel(shots[1]),new RegExp("Стрелы и болты.*"+(start-2)+"/"+start))
    const count=c.state.events.length
    c.state.options.showDebugRun=false
    c.attack(1,1)
    assert.equal(c.state.events.length,count)
})

test("labels explain player and NPC actions without identifying an unseen creature by its token name",()=>{
    const tokens=[{id:"a",name:"Паладин"},{id:"u",name:"Секретное имя"},{id:"b",name:"Следопыт"}]
    const label=(type,data)=>frameLabel({actorId:"a",round:1,type,tokens,...data})
    assert.match(label("stand",{cost:15}),/Встаёт.*15 фт/)
    assert.match(label("possess",{targetId:"b"}),/Одержимость.*Следопыт/)
    assert.match(label("curse"),/Проклятие/)
    assert.match(label("restoreSlot",{level:3}),/Восстановлена ячейка.*3/)
    assert.match(label("restoreSlot",{level:2,pact:true}),/магии договора.*2/i)
    assert.match(label("destroyItem",{name:"Амулет"}),/Предмет уничтожен.*Амулет/)
    assert.match(label("aging",{years:30}),/Старение.*30 лет/)
    assert.match(label("restoreAge",{years:20}),/Старение устранено.*20 лет/)
    assert.match(label("dodge"),/Уклонение/)
    assert.match(label("shield",{name:"Снять щит",ac:13}),/Снять щит.*КД 13/)
    assert.match(label("transform",{form:"Волк"}),/Волк/)
    assert.match(label("wallDamage",{total:17,hp:0}),/17.*разрушен/)
    const sense=label("detect",{targetId:"u",kind:"undead"})
    assert.match(sense,/нежить/i)
    assert.doesNotMatch(sense,/Секретное имя|undead|detect/)
    assert.match(label("detect",{sanctity:"consecrated"}),/освящ/i)
    assert.match(label("detect",{sanctity:"desecrated"}),/оскверн/i)
    assert.match(label("check",{ability:"str",dc:12,roll:7,total:10,success:false}),/Сила.*10.*12.*провал/i)
    assert.match(label("light",{open:false}),/погашен/i)
    assert.match(label("light",{open:true}),/зажжён/i)
    assert.match(label("door",{open:true}),/Открыта/)
    assert.equal(label("finish",{winner:"enemy"}),"1 · Итог · Паладин · Поражение")
})

const map={bounds:{x:0,y:0,width:20,height:20},grid:{type:1,feet:5},defaultLevel:"base",levels:[],tiles:[],lights:[],walls:[]}
const render=(zones,tokens=[])=>sceneFrame(map,{zones,tokens})
test("the scene shows each active light point on this level, never a covered, absent, dormant or audio-only source",()=>{
    const lights=light()
    lights.label="<Свет>"
    lights.points.push({...origin,levelId:"upper"})
    const html=render([lights,...["covered","absent","dormant","soundOnly"].map(k=>({...light(),[k]:true}))])
    assert.equal((html.match(/data-light-point/g)||[]).length,2)
    for(const x of [1.5,4.5]) assert.ok(html.includes('cx="'+x+'" cy="2.5"'))
    assert.match(html,/&lt;Свет&gt;/)
    assert.doesNotMatch(html,/<Свет>|NaN|undefined/)
    assert.equal(render([light()]).includes("data-light-point"),true)
    assert.doesNotMatch(render([{...light(),points:null,position:{...origin,levelId:"upper"}}]),/data-light-point/)
})
test("only sound wall sections are drawn, and wall bands use their segments or ring",()=>{
    const band={kind:"fire",position:origin,radius:30,band:{half:.1,parts:[{x:2,y:3,ux:0,uy:1,length:6}]}}
    const html=render([wall(),band,{...band,band:{x:4,y:2,half:.1,ring:2}}])
    assert.equal((html.match(/<line /g)||[]).length,3)
    assert.match(html,/x1="0" y1="1" x2="2" y2="1"/)
    assert.doesNotMatch(html,/x1="2" y1="1" x2="4" y2="1"|r="11"|NaN/)
    assert.match(html,/x1="2" y1="3" x2="2" y2="9"/)
    assert.match(html,/cx="4" cy="2" r="2"/)
})
test("replay token title carries actual stocks and ignores dismissed summons",()=>{
    const token={position:origin,size:{width:1,height:1},hp:2,name:"Гоблин",id:"g",team:"enemy",
        ammunition:{arrows:{label:"Стрелы и болты",initial:9,remaining:5}}}
    const html=render([], [token,{...token,name:"Дух",excluded:true}])
    assert.match(html,/Стрелы и болты 5\/9/)
    assert.doesNotMatch(html,/Дух/)
})

test("zone projections use grid centers, panels and actual burnt-out Web cells",()=>{
    const panel={halfWidth:10,halfHeight:15,u:[1,0,0],v:[0,0,1]}
    const base={position:origin,radius:10,kind:"barrier"}
    assert.match(render([{...base,panel}]),/x1="-0.5" y1="2.5" x2="3.5" y2="2.5"/)
    assert.match(render([{...base,panel:{...panel,v:[0,1,0]}}]),/<polygon points/)
    assert.match(render([{...base,force:"box"}]),/<rect x="-0.5" y="0.5" width="4"/)
    const anchor={x:1.5,y:2.5,w:.5,h:.5,levelId:"base",elevation:0}
    const web={anchor,feet:5,floor:0,size:2,holes:[true]}
    assert.equal((render([{...base,web}]).match(/<rect /g)||[]).length,3)
    const shell={center:anchor,r:10,feet:5,count:4,sections:[{id:0,hp:30},{id:1,hp:0},{id:4,hp:30,roof:true}]}
    const dome=render([{...base,shell}])
    assert.equal((dome.match(/<path /g)||[]).length,1)
    assert.doesNotMatch(dome,/NaN/)
})

test("ambient lamp marker is governed by the engine's darkness thresholds as well as manual extinguishing",()=>{
    const lamp={id:"dusk",x:1.5,y:1.5,bright:10,dim:15,angle:360,darkness:{min:.7,max:.9}}
    for (const [darkness,on] of [[.2,false],[.7,true],[.9,true],[1,false]]) {
        const scene={...map,darkness,regions:[],lights:[lamp]}
        const html=sceneFrame(scene,{tokens:[]})
        assert.equal(html.includes("#ffe699"),on)
        assert.doesNotMatch(sceneFrame(scene,{tokens:[],extinguished:["dusk"]}),/#ffe699/)
    }
})

test("each actual death save has one frame and keeps the last counts before stabilization",()=>{
    for(const [roll,prior,life,label] of [
        [1,{deathFailures:1},"dead",/к20.*1\b.*провал.*3\/3.*гибель/i],
        [1,{},"unstable",/к20.*1\b.*провал.*2\/3/i],
        [7,{},"unstable",/к20.*7\b.*провал.*1\/3/i],
        [8,{deathSuccesses:2},"stable",/к20.*8\b.*успех.*3\/3.*стабилиз/i],
        [20,{deathFailures:2},"active",/к20.*20\b.*1 хит/i]
    ]) {
        const {sim,state,actor}=verticalScene([])
        state.options.showDebugRun=true
        state.options.useDeathSaves=true
        Object.assign(actor,{lifeState:"unstable",currentHP:0,deathSuccesses:0,deathFailures:0,...prior})
        actor.saveBonuses.death=2
        const dice={d20:()=>roll}
        sim.rollDeathSave(state,actor,dice)
        const events=state.events.filter(e=>e.type==="deathSave")
        assert.equal(events.length,1)
        const [event]=events
        assert.equal(event.roll,roll)
        assert.equal(event.bonus,2)
        assert.equal(event.actorId,actor.id)
        assert.equal(actor.lifeState,life)
        assert.match(frameLabel(event),/Спасбросок от смерти/)
        assert.match(frameLabel(event),label)
        assert.equal(event.tokens.find(t=>t.id===actor.id).hp,roll===20?1:0)
        if (life==="stable") assert.equal(actor.deathSuccesses,0)
        if (life==="dead") assert.deepEqual(state.events.slice(-2).map(e=>e.type),["deathSave","death"])
    }
})
