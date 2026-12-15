import assert from "node:assert/strict";
import test from "node:test";

globalThis.foundry = {
  applications: {
    api: {
      ApplicationV2: class {
        constructor() {}
        render() {}
        _onClose() {}
      }
    }
  }
};

globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
globalThis.game = { settings: { get() { return {}; } } };
globalThis.document = {
  createElement() {
    return {
      _text: "",
      set textContent(value) {
        this._text = String(value ?? "");
      },
      get innerHTML() {
        return this._text
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;");
      }
    };
  }
};

const { EncounterSimulatorApp, BattleReplayWindow } = await import("../scripts/encounter-simulator-app.mjs");
const { COMBAT_BEHAVIOR_SETTING_DEFINITIONS } = await import("../scripts/combat-behavior-settings.mjs");

test("encounter simulator behavior settings render readable Russian text", () => {
  const app = new EncounterSimulatorApp();
  const html = app.renderContent();

  assert.doesNotMatch(html, /Рџ|Рќ|РЎ|РЅ|СЃ|С€|С‹|С…|СЊ/);
  assert.match(html, /Поведение существ/);
  assert.match(html, /Сохранить дефолты/);
});

test("encounter simulator keeps only intelligence sliders visible by default", () => {
  const app = new EncounterSimulatorApp();
  const html = app.renderBehaviorSettings();

  assert.match(html, /data-action="set-behavior-tab"/);
  assert.match(html, /Интеллект мобов/);
  assert.match(html, /Интеллект игроков/);
  assert.doesNotMatch(html, /Риск провокации/);
  assert.doesNotMatch(html, /Spawn radius/);
});

test("encounter simulator renders full behavior settings in the advanced tab", () => {
  const app = new EncounterSimulatorApp();
  app.behaviorTab = "advanced";
  const html = app.renderBehaviorSettings();

  assert.match(html, /Полные настройки/);
  assert.match(html, /Риск провокации/);
  assert.match(html, /Spawn radius/);
  assert.doesNotMatch(html, /Интеллект мобов/);
});

test("behavior setting hints render as tooltips instead of visible helper text", () => {
  const app = new EncounterSimulatorApp();
  app.behaviorTab = "advanced";
  const html = app.renderBehaviorSettings();
  const riskDefinition = COMBAT_BEHAVIOR_SETTING_DEFINITIONS.find(definition => definition.key === "opportunityRiskTolerance");
  const escapedHint = riskDefinition.hint.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

  assert.ok(riskDefinition?.hint);
  assert.doesNotMatch(html, /<small>/);
  assert.match(html, new RegExp(`title="${escapedHint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
});

test("range option updates without re-rendering the app", () => {
  const app = new EncounterSimulatorApp();
  let refreshCount = 0;
  let outputText = "";
  app.refresh = () => { refreshCount += 1; };

  app.updateOption({
    type: "range",
    value: "10",
    checked: false,
    dataset: { option: "enemyTacticalIntelligence" },
    closest() {
      return {
        querySelector(selector) {
          assert.equal(selector, "output");
          return {
            set textContent(value) {
              outputText = value;
            }
          };
        }
      };
    }
  });

  assert.equal(app.simOptions.enemyTacticalIntelligence, 10);
  assert.equal(outputText, "10/10");
  assert.equal(refreshCount, 0);
});

test("number option updates without re-rendering the app", () => {
  const app = new EncounterSimulatorApp();
  let refreshCount = 0;
  app.refresh = () => { refreshCount += 1; };

  app.updateOption({
    type: "number",
    value: "12",
    checked: false,
    dataset: { option: "maxRounds" }
  });

  assert.equal(app.simOptions.maxRounds, 12);
  assert.equal(refreshCount, 0);
});

test("checkbox option still re-renders dependent controls", () => {
  const app = new EncounterSimulatorApp();
  let refreshCount = 0;
  app.refresh = () => { refreshCount += 1; };

  app.updateOption({
    type: "checkbox",
    value: "",
    checked: true,
    dataset: { option: "showDecisionReasons" }
  });

  assert.equal(app.simOptions.showDecisionReasons, true);
  assert.equal(app.simOptions.showDebugRun, true);
  assert.equal(refreshCount, 1);
});

test("encounter simulator exposes battle replay in the debug panel header", () => {
  const app = new EncounterSimulatorApp({
    combatants: [
      {
        id: "hero",
        name: "Hero",
        team: "party",
        img: "actors/hero.webp",
        position: { x: 1, y: 2 },
        size: { width: 1, height: 1 }
      },
      {
        id: "dragon",
        name: "Dragon",
        team: "enemy",
        img: "actors/dragon.webp",
        position: { x: 10, y: 10 },
        size: { width: 4, height: 4 }
      }
    ]
  });
  app.debugLog = [
    "Раунд 1: [movement] Hero moves (1, 2) -> (3, 4) toward Dragon",
    "Раунд 1: [template] Dragon places Fire Breath (cone 90 ft) from (10, 12); covering Hero"
  ];
  app.summary = buildSummaryStub();

  const html = app.renderResults();
  const titleIndex = html.indexOf("Предупреждения и debug");
  const buttonIndex = html.indexOf('data-action="open-battle-replay"');
  const detailsIndex = html.indexOf("Debug-лог одного боя");

  assert.ok(titleIndex >= 0);
  assert.ok(buttonIndex > titleIndex);
  assert.ok(buttonIndex < detailsIndex);
  assert.match(html, /data-action="open-battle-replay"/);
  assert.doesNotMatch(html, /ttg-battle-map/);
  assert.doesNotMatch(html, /data-action="battle-frame-next"/);
  assert.match(html, /Раунд 1: \[movement\]/);
});

test("debug log itself does not hide the battle replay control to the right of long lines", () => {
  const app = new EncounterSimulatorApp();
  app.debugLog = [
    `Раунд 1: [reasoning] ${"very-long-token-".repeat(50)}`
  ];

  const html = app.renderDebug();

  assert.doesNotMatch(html, /open-battle-replay/);
  assert.match(html, /very-long-token/);
});

test("encounter simulator creates a battle replay window from current data", () => {
  const app = new EncounterSimulatorApp({
    combatants: [{ name: "Hero", team: "party", position: { x: 1, y: 2 } }]
  });
  app.debugLog = ["Раунд 1: [movement] Hero moves (1, 2) -> (3, 4) toward Dragon"];

  const replay = app.createBattleReplayWindow();

  assert.ok(replay instanceof BattleReplayWindow);
  assert.equal(replay.combatants, app.combatants);
  assert.equal(replay.debugLog, app.debugLog);
});

test("battle replay window renders map from debug log", () => {
  const replay = new BattleReplayWindow({
    combatants: [
      {
        id: "hero",
        name: "Hero",
        team: "party",
        img: "actors/hero.webp",
        position: { x: 1, y: 2 },
        size: { width: 1, height: 1 },
        activeEffects: [
          {
            kind: "twilight-sanctuary",
            label: "Twilight Sanctuary",
            auraRadius: 30,
            tags: ["aura"]
          }
        ]
      },
      {
        id: "dragon",
        name: "Dragon",
        team: "enemy",
        img: "actors/dragon.webp",
        position: { x: 10, y: 10 },
        size: { width: 4, height: 4 },
        actions: [
          {
            name: "Fire Breath",
            aoeShape: "cone",
            areaSize: 90,
            aoeAngle: 60
          }
        ]
      }
    ],
    debugLog: [
      "Раунд 1: [movement] Hero moves (1, 2) -> (3, 4) toward Dragon",
      "Раунд 1: [template] Dragon places Fire Breath (cone 90 ft) from (10, 12); covering Hero"
    ]
  });
  replay.frameIndex = 1;

  const html = replay.renderContent();

  assert.match(html, /80х80\.jpg/);
  assert.match(html, /actors\/hero\.webp/);
  assert.match(html, /actors\/dragon\.webp/);
  assert.match(html, /Hero/);
  assert.match(html, /2 \/ 2/);
  assert.match(html, /data-action="battle-frame-next"/);
  assert.match(html, /Раунд 1: \[template\]/);
  assert.match(html, /ttg-battle-template/);
  assert.match(html, /ttg-battle-template--cone/);
  assert.match(html, /ttg-battle-aura/);
  assert.match(html, /Twilight Sanctuary/);
});

test("battle replay source radius templates expand from large token edges", () => {
  const replay = new BattleReplayWindow({
    combatants: [
      {
        id: "dragon",
        name: "Dragon",
        team: "enemy",
        img: "actors/dragon.webp",
        position: { x: 37, y: 57 },
        size: { width: 4, height: 4 },
        actions: [
          {
            name: "Wing Attack",
            aoeShape: "sphere",
            areaOrigin: "self",
            areaSize: 15
          }
        ]
      },
      {
        id: "hero",
        name: "Hero",
        team: "party",
        img: "actors/hero.webp",
        position: { x: 42, y: 56 },
        size: { width: 1, height: 1 }
      }
    ],
    debugLog: [
      "Раунд 1: [spawn] Dragon: (37, 57)",
      "Раунд 1: [spawn] Hero: (42, 56)",
      "Раунд 1: [template] Dragon places Wing Attack (sphere 15 ft) from (39, 59); covering Hero"
    ]
  });
  replay.frameIndex = 2;

  const html = replay.renderContent();

  assert.match(html, /<rect class="ttg-battle-template ttg-battle-template--sphere"/);
  assert.match(html, /x="2380"/);
  assert.match(html, /y="3780"/);
  assert.match(html, /width="700"/);
  assert.match(html, /height="700"/);
  assert.match(html, /rx="210"/);
  assert.doesNotMatch(html, /<circle class="ttg-battle-template ttg-battle-template--sphere"/);
});

test("battle replay navigation advances frame without re-rendering", () => {
  const replay = new BattleReplayWindow({
    debugLog: [
      "Раунд 1: [movement] Hero moves (1, 2) -> (3, 4) toward Dragon",
      "Раунд 1: [movement] Dragon moves (10, 10) -> (8, 8) toward Hero"
    ]
  });
  let renderCount = 0;
  replay.render = () => { renderCount += 1; };

  replay.onReplayAction("battle-frame-next");
  replay.onReplayAction("battle-frame-prev");

  assert.equal(replay.frameIndex, 0);
  assert.equal(renderCount, 0);
});

test("battle replay keeps zoom while changing frames", () => {
  const replay = new BattleReplayWindow({
    debugLog: [
      "Раунд 1: [movement] Hero moves (1, 2) -> (3, 4) toward Dragon",
      "Раунд 1: [movement] Dragon moves (10, 10) -> (8, 8) toward Hero"
    ]
  });

  replay.setZoom(1.4);
  replay.onReplayAction("battle-frame-next");

  assert.equal(replay.frameIndex, 1);
  assert.equal(replay.zoom, 1.4);
});

test("battle replay pans the map while left mouse is held", () => {
  const replay = new BattleReplayWindow();
  const classList = new Set();
  const scroller = {
    scrollLeft: 100,
    scrollTop: 200,
    setPointerCapture() {},
    releasePointerCapture() {},
    classList: {
      add(name) { classList.add(name); },
      remove(name) { classList.delete(name); }
    }
  };
  replay.root = {
    querySelector(selector) {
      return selector === "[data-replay-scroll]" ? scroller : null;
    }
  };

  replay.onPointerDown({
    button: 0,
    pointerId: 1,
    clientX: 50,
    clientY: 80,
    target: { closest: selector => selector === "[data-replay-scroll]" ? scroller : null },
    preventDefault() {}
  });
  replay.onPointerMove({
    pointerId: 1,
    clientX: 20,
    clientY: 60,
    preventDefault() {}
  });
  replay.onPointerUp({ pointerId: 1 });

  assert.equal(scroller.scrollLeft, 130);
  assert.equal(scroller.scrollTop, 220);
  assert.equal(classList.has("is-panning"), false);
});

function buildSummaryStub() {
  return {
    danger: { label: "тест", score: 0, instability: 0 },
    completed: 1,
    requestedIterations: 1,
    partyWinRate: 0,
    enemyWinRate: 0,
    timeoutRate: 0,
    averageRounds: 1,
    medianRounds: 1,
    minRounds: 1,
    maxRounds: 1,
    mostCommonEndRound: 1,
    anyPartySurvived: 0,
    anyPartySurvivedRate: 0,
    noDeaths: 0,
    noDeathsRate: 0,
    noDrops: 0,
    noDropsRate: 0,
    tpk: 0,
    tpkRate: 0,
    averagePartySurvivors: 0,
    averagePartyDrops: 0,
    averagePartyDeaths: 0,
    mostFrequentDrop: { name: "" },
    partyStats: [],
    enemyStats: [],
    resourceStats: {
      averagePartyResources: 0,
      averagePartyWinResources: 0,
      averageEnemyResources: 0,
      mostUsedResources: [],
      mostUsedActions: []
    },
    roundStats: [],
    warnings: []
  };
}

test("a replay only changes two active rows per step, preserves the log on zoom, and replaces it on new data",()=>{
  const replay=new BattleReplayWindow()
  const events=Array.from({length:128},(_,i)=>({type:"move",round:i}))
  const debugLog=events.map((_,i)=>"frame "+i)
  let built=0,added=0,removed=0
  const log={children:events.map(()=>({classList:{add(){added++},remove(){removed++}}})),
    scrollTop:121,set innerHTML(html){built+=(html.match(/<li /g)??[]).length}}
  replay.root={querySelector:s=>s==="[data-replay-log]"?log:null}
  replay.updateData({debugLog,events})
  for(let i=1;i<events.length;i++) replay.goToFrame(i)
  replay.setZoom(1.2)
  assert.equal(built,128)
  assert.equal(added,127)
  assert.equal(removed,127)
  assert.equal(log.scrollTop,121)
  replay.updateData({debugLog:["new","entry"],events:events.slice(0,2)})
  assert.equal(built,130)
  assert.equal(replay.frameIndex,0)
})

test("the expanded card pins one SRD group by profile and tier, keeps the preset and never edits other actions",async()=>{
  const {prepare}=await import("./srd/summon-fixture.mjs")
  const {readPreset}=await import("../scripts/combat/preset.mjs")
  const app=new EncounterSimulatorApp()
  const c=prepare("conjure-animals",{slot:5})
  c.actor.actions.unshift({name:"first",srd:{key:"bless"},attacks:[]})
  app.combatants=[c.actor,c.target]
  let invalidations=0
  app.tools.invalidate=()=>++invalidations
  const render=()=>app.renderActionDetails(c.action,0,1)
  const set=(f,v)=>app.updateSummon({value:v,dataset:{index:"0",actionIndex:"1",summon:f}})
  const html=render()
  assert.match(html,/data-summon="summonCount"/)
  assert.match(html,/data-summon="summonProfile"/)
  assert.match(html,/value="wolf"/)
  assert.match(html,/16 ×/)
  assert.doesNotMatch(html,/value="satyr"/)
  assert.doesNotMatch(app.renderActionDetails(c.actor.actions[0],0,0),/data-summon=/)
  set("summonCount","8")
  set("summonProfile","wolf")
  assert.equal(c.action.srd.summonCount,8)
  assert.equal(c.action.srd.summonProfile,"wolf")
  assert.deepEqual(c.actor.actions[0].srd,{key:"bless"})
  assert.match(render(),/value="wolf" selected/)
  assert.equal(invalidations,2)
  set("summonProfile","wolf")
  set("summonProfile","satyr")
  set("summonProfile","brown-bear")
  set("key","conjure-fey")
  assert.equal(invalidations,2)
  const copy=readPreset(JSON.stringify(app.buildPreset()),true).combatants[0]
  assert.equal(copy.actions[1].srd.summonProfile,"wolf")
  assert.equal(copy.actions[1].srd.summonCount,8)
  assert.ok(c.cast())
  assert.equal(c.party().length,16)
  set("summonProfile","")
  set("summonCount","")
  assert.equal(c.action.srd.summonProfile,undefined)
  assert.equal(c.action.srd.summonCount,undefined)
})

test("different summon sources present only relevant controls and preserve the no-map assumption",async()=>{
  const {prepare}=await import("./srd/summon-fixture.mjs")
  const app=new EncounterSimulatorApp()
  const card=key=>{
    const c=prepare(key)
    app.combatants=[c.actor,c.target]
    return app.renderActionDetails(c.action,0,0)
  }
  assert.match(card("conjure-elemental"),/data-summon="summonElement"/)
  assert.doesNotMatch(card("conjure-celestial"),/summonCount/)
  assert.match(card("animate-dead"),/value="renew"/)
  assert.match(card("animate-objects"),/без карты/i)
  app.scene={objects:[]}
  assert.doesNotMatch(card("animate-objects"),/без карты/i)
})

test("Enhance Ability records an explicit choice on the one spell and restores automatic selection",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const app=new EncounterSimulatorApp()
    const c=setup(["bane","enhance-ability"])
    app.combatants=[c.actor,c.target]
    const index=c.actor.actions.findIndex(a=>a.srd?.key==="enhance-ability")
    const action=c.actor.actions[index]
    const render=()=>app.renderActionDetails(action,0,index)
    const before=render()
    assert.match(before,/data-spell-choice="ability"/)
    for(const name of ["Бычья сила","Кошачья ловкость","Медвежья выносливость","Лисья хитрость","Совиная мудрость","Орлиное великолепие"])
        assert.ok(before.includes(name))
    let changes=0
    app.tools.invalidate=()=>++changes
    const set=(value,idx=index)=>app.updateSpellChoice({value,dataset:{spellChoice:"ability",index:"0",actionIndex:String(idx)}})
    set("dex")
    set("dex")
    set("constructor")
    set("wis",c.actor.actions.indexOf(c.action))
    assert.equal(changes,1)
    assert.equal(action.srd.ability,"dex")
    assert.equal(c.action.srd.key,"bane")
    assert.equal(c.action.srd.ability,undefined)
    assert.match(render(),/value="dex" selected/)
    const copy=readPreset(JSON.stringify(app.buildPreset()),true)
    assert.equal(copy.combatants[0].actions[index].srd.ability,"dex")
    copy.combatants[0].actions[index].srd.ability="constructor"
    assert.throws(()=>readPreset(JSON.stringify({combatants:copy.combatants}),true),/пресета/)
    app.progress.running=true
    set("int")
    assert.equal(changes,1)
    app.progress.running=false
    set("")
    assert.equal(action.srd.ability,undefined)
    assert.equal(changes,2)
})

test("an optional guard password is bounded, safely escaped and copied with only the associated spell",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const c=setup(["faithful-hound","bane"])
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,c.target]
    const index=c.actor.actions.indexOf(c.action)
    const html=()=>app.renderActionDetails(c.action,0,index)
    const edit=(value,idx=index)=>app.updateSpellChoice({value,dataset:{spellChoice:"houndPassword",index:"0",actionIndex:String(idx)}})
    assert.match(html(),/data-spell-choice="houndPassword"/)
    const word='Ветер"><i>'
    let changes=0
    app.tools.invalidate=()=>++changes
    edit(word)
    edit(word)
    edit("a".repeat(65))
    edit(word,c.actor.actions.findIndex(a=>a.srd?.key==="bane"))
    assert.equal(changes,1)
    assert.match(html(),/Ветер&quot;&gt;&lt;i&gt;/)
    assert.ok(!html().includes(word))
    c.target.srd.spokenPassword=word
    const data=app.buildPreset(),copy=()=>readPreset(JSON.stringify(data),true)
    assert.equal(copy().combatants[0].actions[index].srd.houndPassword,word)
    assert.equal(copy().combatants[1].srd.spokenPassword,word)
    data.combatants[1].srd.spokenPassword=["bad"]
    assert.throws(copy,/пресета/)
    edit("")
    assert.equal(c.action.srd.houndPassword,undefined)
    assert.equal(changes,2)
})

test("form choices use lawful species and survive a preset round trip, including class and known-form restrictions",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const app=new EncounterSimulatorApp(), c=setup(["wild-shape","polymorph","animal-shapes"])
    app.combatants=[c.actor,c.target]
    const idx=key=>c.actor.actions.findIndex(a=>a.srd?.key===key)
    const html=k=>app.renderActionDetails(c.actor.actions[idx(k)],0,idx(k))
    let changes=0
    app.tools.invalidate=()=>++changes
    const edit=(value,key="wild-shape")=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(idx(key)),spellChoice:"formProfile"}})
    c.actor.srd.classes.druid=2
    const before=html("wild-shape")
    assert.match(before,/data-spell-choice="formProfile"/)
    assert.match(before,/value="wolf"/)
    assert.doesNotMatch(before,/value="(crab|air-elemental|bat|giant-spider)"/)
    assert.match(html("polymorph"),/value="giant-ape"/)
    assert.doesNotMatch(html("animal-shapes"),/value="giant-ape"/)
    c.actor.srd.seenBeasts=["wolf"]
    assert.doesNotMatch(html("wild-shape"),/value="rat"/)
    edit("bat")
    edit("constructor")
    assert.equal(changes,0)
    edit("wolf")
    edit("wolf")
    assert.equal(changes,1)
    assert.match(html("wild-shape"),/value="wolf" selected/)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const copy=()=>readPreset(JSON.stringify(data),true).combatants[0]
    assert.equal(copy().actions[idx("wild-shape")].srd.formProfile,"wolf")
    assert.deepEqual(copy().srd.seenBeasts,["wolf"])
    data.combatants[0].srd.seenBeasts.push("not-a-beast")
    assert.throws(copy,/пресета/)
    delete data.combatants[0].srd.seenBeasts
    data.combatants[0].actions[idx("polymorph")].srd.formProfile="air-elemental"
    assert.throws(copy,/пресета/)
    edit("")
    assert.ok(!c.action.srd.formProfile)
    assert.equal(changes,2)
})

test("Polymorph can be prepared as control or support on one card without leaking to other forms",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const c=setup(["polymorph","wild-shape"])
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,c.target]
    const index=c.actor.actions.indexOf(c.action)
    const choose=(value,i=index)=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(i),spellChoice:"formTarget"}})
    let changes=0
    app.tools.invalidate=()=>++changes
    const html=()=>app.renderActionDetails(c.action,0,index)
    assert.match(html(),/data-spell-choice="formTarget"/)
    choose("enemy")
    choose("enemy")
    choose("bad")
    choose("ally",c.actor.actions.findIndex(a=>a.srd?.key==="wild-shape"))
    assert.equal(changes,1)
    assert.match(html(),/value="enemy" selected/)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const copy=()=>readPreset(JSON.stringify(data),true)
    assert.equal(copy().combatants[0].actions[index].srd.formTarget,"enemy")
    data.combatants[0].actions[index].srd.formTarget="test"
    assert.throws(copy,/пресета/)
    choose("ally")
    assert.equal(c.action.srd.formTarget,"ally")
    choose("")
    assert.equal(c.action.srd.formTarget,undefined)
})

test("Animal Shapes lets the caster opt in and stores independent profile overrides by stable ally ID",async()=>{
    const {setup,fighter}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const c=setup(["animal-shapes"])
    const friend=fighter("buddy","party",[])
    friend.tokenId="buddyToken"
    friend.name='C <test>'
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,friend,c.target]
    const index=c.actor.actions.indexOf(c.action)
    const choose=(spellChoice,value,member)=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice,member}})
    let changes=0
    app.tools.invalidate=()=>++changes
    const html=()=>app.renderActionDetails(c.action,0,index)
    assert.match(html(),/data-spell-choice="formSelf"/)
    assert.match(html(),/data-member="buddyToken"/)
    assert.doesNotMatch(html(),/C <test>/)
    choose("formSelf","yes")
    choose("formSelf","yes")
    choose("formProfile","giant-ape","buddyToken")
    choose("formProfile","wolf",c.target.id)
    choose("formProfile","wolf","__proto__")
    choose("formProfile","giant-owl","buddyToken")
    choose("formProfile","giant-owl","buddyToken")
    assert.equal(changes,2)
    assert.match(html(),/data-member="buddyToken"[^>]+value="giant-owl"/)
    assert.match(html(),/value="yes" selected/)
    assert.equal(c.action.srd.formProfile,undefined)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    // A manual encounter has no live scene attached.
    data.combatants[1].tokenId=""
    const copy=()=>readPreset(JSON.stringify(data),true).combatants[0].actions[index].srd
    assert.deepEqual(copy().formProfiles,{buddyToken:"giant-owl"})
    assert.equal(copy().formSelf,true)
    const obj=data.combatants[0].actions[index].srd
    for(const invalid of [true,[],{a:"orc"},{a:null},{"":"wolf"}]) {
        obj.formProfiles=invalid
        assert.throws(copy,/пресета/)
    }
    delete obj.formProfiles
    obj.formSelf="true"
    assert.throws(copy,/пресета/)
    choose("formProfile","","buddyToken")
    choose("formSelf","")
    assert.equal(c.action.srd.formProfiles,undefined)
    assert.equal(c.action.srd.formSelf,undefined)
})

test("Giant Insect offers only four legal species and stores its selection in the encounter",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const c=setup(["giant-insect"])
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,c.target]
    const index=c.actor.actions.indexOf(c.action)
    const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice:"formProfile"}})
    let changes=0
    app.tools.invalidate=()=>++changes
    const html=()=>app.renderActionDetails(c.action,0,index)
    for(const kind of ["scorpion","wasp","centipede","spider"]) assert.match(html(),new RegExp('value="giant-'+kind+'"'))
    assert.doesNotMatch(html(),/value="wolf"/)
    edit("wolf")
    edit("giant-spider")
    edit("giant-spider")
    assert.equal(changes,1)
    assert.match(html(),/value="giant-spider" selected/)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const copy=()=>readPreset(JSON.stringify(data),true)
    assert.equal(copy().combatants[0].actions[index].srd.formProfile,"giant-spider")
    data.combatants[0].actions[index].srd.formProfile="giant-owl"
    assert.throws(copy,/пресета/)
    edit("")
    assert.equal(c.action.srd.formProfile,undefined)
})

test("summoning item details explain dice, unsafe horns and elemental requirements without exposing random choices",async()=>{
    const {CombatActionModel}=await import("../scripts/combat-simulator.mjs")
    const {itemSummons}=await import("../scripts/srd/summon-item-sources.mjs")
    const app=new EncounterSimulatorApp()
    const details=(key,trained=true)=>{
        const d=itemSummons.find(d=>d.key===key)
        const action=new CombatActionModel({id:"x",name:"Item",type:"srd",actionSlot:"action",tags:["magicItem"],
            srd:{key,device:true,summonItem:d.id,trained}})
        app.combatants=[{actions:[action],team:"party"}]
        const html=app.renderActionDetails(action,0,0)
        assert.doesNotMatch(html,/data-summon="summonProfile"/)
        return html
    }
    assert.match(details("bag-of-tricks-tan"),/к8.*бонусн/)
    assert.match(details("brass-horn-of-valhalla"),/3к4\+3/)
    assert.match(details("iron-horn-of-valhalla",false),/нападут/)
    assert.match(details("stone-of-controlling-earth-elementals"),/земл/)
    assert.match(details("elemental-gem-of-air"),/концентрац/)
    assert.match(details("censer-of-controlling-air-elementals"),/data-spell-choice="readyForSummoning"/)
})

test("series summary distinguishes suppressed summons from active and hostile animals",()=>{
    const app=new EncounterSimulatorApp()
    const row={name:"Волк",team:"party",count:4,turns:0,damageDealt:0,damageTaken:0,healingDone:0}
    app.summary={...buildSummaryStub(),summonStats:[row]}
    assert.doesNotMatch(app.renderResults(),/Под преградой магии/i)
    row.suppressed=2
    assert.match(app.renderResults(),/Под преградой магии к концу боя[^<]*2/i)
    delete row.suppressed
    row.hostile={...row,count:1,suppressed:1}
    const html=app.renderResults()
    assert.match(html,/Без контроля[\s\S]{1,150}Под преградой магии к концу боя[^<]*1/i)
    assert.equal(html.match(/Под преградой магии/gi).length,1)
})

test("figure details show fixed bodies, timer, charges and practical restrictions in place of a random selector",async()=>{
    const {CombatActionModel}=await import("../scripts/combat-simulator.mjs")
    const {itemSummons}=await import("../scripts/srd/summon-item-sources.mjs")
    const app=new EncounterSimulatorApp()
    const details=(suffix,figurines)=>{
        const key="figurine-of-wondrous-power-"+suffix
        const d=itemSummons.find(d=>d.key===key)
        const action=new CombatActionModel({id:"x",name:"Item",type:"srd",actionSlot:"action",tags:["magicItem"],
            srd:{key,device:true,summonItem:d.id,figurines,goodAlignment:d.defendOnly}})
        app.combatants=[{actions:[action],team:"party"}]
        const html=app.renderActionDetails(action,0,0)
        assert.doesNotMatch(html,/data-summon="summonProfile"/)
        assert.match(html,/касани/)
        return html
    }
    assert.match(details("golden-lions",1),/один лев.*1 заряд/i)
    assert.match(details("golden-lions",2),/два льва.*2 заряда/i)
    assert.match(details("ivory-goat-of-traveling"),/час.*подобрать/)
    assert.match(details("serpentine-owl"),/мыслен/)
    assert.match(details("obsidian-steed"),/самозащит.*10%/)
    assert.match(details("onyx-dog"),/невидим.*60/)
    for (const key of ["ivory-goat-of-terror","ebony-fly"]) assert.match(details(key),/не атакует/i)
    assert.match(details("bronze-griffon"),/6 ч/)
})

test("both lion choices show the shared stock, including an already spent charge on the original actor",async()=>{
    const {CombatActionModel}=await import("../scripts/combat-simulator.mjs")
    const app=new EncounterSimulatorApp()
    const key="figurine-of-wondrous-power-golden-lions"
    for (const figurines of [1,2]) {
        const action=new CombatActionModel({id:"x",name:"Фигурка",type:"srd",actionSlot:"action",tags:["magicItem"],
            costs:[{key:"uses:gold",cost:figurines,remaining:1}],srd:{key,device:true,figurines}})
        app.combatants=[{actions:[action],team:"party"}]
        assert.match(app.renderActionDetails(action,0,0),/Осталось зарядов — 1/)
        app.combatants[0].pools={"uses:gold":0}
        assert.match(app.renderActionDetails(action,0,0),/Осталось зарядов — 0/)
    }
})

test("the GM can change and reset only rolled armor and the preset retains its original d10",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const armor={type:"equipment",name:"Опасный <тег>",id:"owned",_stats:{compendiumSource:"Compendium.dnd5e.items.Item.698gLyJ4JKVVMF53"},
        system:{type:{value:"light",baseItem:"padded"},identifier:"padded-armor-of-resistance",attunement:"required",equipped:true,attuned:true}}
    const {actor,target}=setup([armor]),app=new EncounterSimulatorApp()
    app.combatants=[actor,target]
    let changes=0
    app.tools.invalidate=()=>++changes
    const w=actor.srd.wards.resistanceArmor
    const html=()=>app.renderCombatantDetails(actor,0)
    const change=(value,event)=>app.updateCombatant({value,dataset:{index:"0",combatantField:"resistanceArmor"}},event)
    assert.match(html(),/Доспех сопротивления/)
    assert.match(html(),/data-combatant-field="resistanceArmor"/)
    assert.match(html(),/value="auto" selected/)
    assert.doesNotMatch(html(),/<тег>/)
    const wanted=w.rolled==="fire"?"force":"fire"
    change(wanted,"input")
    change("piercing")
    assert.equal(changes,0)
    app.progress.running=true
    change(wanted)
    assert.equal(changes,0)
    app.progress.running=false
    change(wanted)
    change(wanted)
    assert.equal(changes,1)
    assert.equal(w.mode,"manual")
    assert.match(html(),new RegExp('value="'+wanted+'" selected'))
    const preset=JSON.parse(JSON.stringify(app.buildPreset()))
    const read=()=>readPreset(JSON.stringify(preset),true).combatants[0]
    assert.deepEqual(read().srd.wards.resistanceArmor,w)
    change("auto")
    assert.equal(w.type,w.rolled)
    assert.equal(w.mode,"automatic")
    assert.equal(changes,2)
    for(const patch of [{mode:"automatic"},{type:"slashing"},{rolled:wanted},{origin:"bogus"},{sourceId:null},{mode:"fixed"}]){
        preset.combatants[0].srd.wards.resistanceArmor={...w,type:wanted,mode:"manual",...patch}
        assert.throws(read,/пресета/)
    }
    delete preset.combatants[0].srd.wards.resistanceArmor
    assert.ok(read())
    armor.flags={"rebreya-gen":{resistanceType:"fire"}}
    const fixed=setup([armor]).actor
    app.combatants[0]=fixed
    const locked=app.renderCombatantDetails(fixed,0)
    assert.doesNotMatch(locked,/data-combatant-field="resistanceArmor"/)
    assert.match(locked,/огонь/i)
    change("cold")
    assert.equal(fixed.srd.wards.resistanceArmor.type,"fire")
    assert.equal(changes,2)
})

test("size options persist a single mode and object identity, reject unknown modes and clear stale targets",async()=>{
    const {verticalScene}=await import("./srd/vertical-scene.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const obj={name:'<strong>Ящик</strong>',weight:24}
    const tiles=[{id:"box",x:400,y:200,width:100,height:100,flags:{"rebreya-gen":{object:obj}}}]
    const c=verticalScene(["enlarge-reduce"],{tiles})
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,c.target]
    app.scene=c.state.scene
    const index=c.actor.actions.indexOf(c.action)
    const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice:"sizeMode"}})
    const html=()=>app.renderActionDetails(c.action,0,index)
    let count=0
    app.tools.invalidate=()=>count++
    for(const mode of ["enlarge","reduce","self-enlarge","self-reduce","enlarge|tile:box","reduce|tile:box"]) assert.ok(html().includes('value="'+mode+'"'),mode)
    assert.ok(!html().includes(obj.name))
    edit("enlarge|tile:none")
    edit("giant")
    edit("reduce|tile:box")
    edit("reduce|tile:box")
    assert.equal(count,1)
    assert.match(html(),/value="reduce\|tile:box" selected/)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const copy=()=>readPreset(JSON.stringify(data),true).combatants[0].actions[index].srd
    assert.equal(copy().objectId,"tile:box")
    assert.equal(copy().sizeMode,"reduce")
    const saved=data.combatants[0].actions[index].srd
    for(const value of ["giant","self-reduce",false]) {
        saved.sizeMode=value
        assert.throws(copy,/пресета/)
    }
    saved.sizeMode="reduce"
    saved.metamagic="twinned-spell"
    assert.throws(copy,/пресета/)
    edit("self-enlarge")
    assert.equal(c.action.srd.sizeMode,"self-enlarge")
    assert.equal(c.action.srd.objectId,undefined)
    edit("")
    assert.equal(c.action.srd.sizeMode,undefined)
    assert.equal(count,3)
})

test("the spell and the at-will invocation store the initial Alter Self mode and reject unrecognized values",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    for(const grant of ["alter-self","master-of-myriad-forms"]) {
        const {actor,target,action}=setup([grant])
        const app=new EncounterSimulatorApp()
        app.combatants=[actor,target]
        const index=actor.actions.indexOf(action)
        const html=()=>app.renderActionDetails(action,0,index)
        const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice:"alterMode"}})
        let edits=0
        app.tools.invalidate=()=>++edits
        for(const mode of ["slashing","piercing","bludgeoning","aquatic","appearance"])
            assert.ok(html().includes('value="'+mode+'"'),mode)
        edit("cold")
        edit("aquatic")
        edit("aquatic")
        assert.equal(edits,1)
        assert.match(html(),/value="aquatic" selected/)
        const data=JSON.parse(JSON.stringify(app.buildPreset()))
        const read=()=>readPreset(JSON.stringify(data),true).combatants[0].actions[index].srd
        assert.equal(read().alterMode,"aquatic")
        data.combatants[0].actions[index].srd.alterMode="constructor"
        assert.throws(read,/пресета/)
        edit("")
        assert.equal(action.srd.alterMode,undefined)
        assert.equal(edits,2)
    }
})

test("the initial spell choice offers all six Contagion outcomes, rejects invalid input and preserves automatic mode",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {actor,target,action}=setup(["contagion"])
    const app=new EncounterSimulatorApp()
    app.combatants=[actor,target]
    const index=actor.actions.indexOf(action)
    const html=()=>app.renderActionDetails(action,0,index)
    const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice:"disease"}})
    let edits=0
    app.tools.invalidate=()=>++edits
    for (const mode of ["filth-fever","seizure","mindfire","slimy-doom","blinding-sickness","flesh-rot"])
        assert.ok(html().includes('value="'+mode+'"'),mode)
    edit("toString")
    edit("seizure")
    edit("seizure")
    assert.equal(edits,1)
    assert.match(html(),/value="seizure" selected/)
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const read=()=>readPreset(JSON.stringify(data),true).combatants[0].actions[index].srd
    assert.equal(read().disease,"seizure")
    data.combatants[0].actions[index].srd.disease="constructor"
    assert.throws(read,/пресета/)
    edit("")
    assert.equal(action.srd.disease,undefined)
    assert.equal(edits,2)
})

test("both hood settings survive a preset, reject malformed fields and leave the original holder unchanged",async()=>{
    const {CombatActionModel}=await import("../scripts/combat-simulator.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {setup}=await import("./srd/duel.mjs")
    for (const kind of ["elven","manta"]) {
        const {actor,target}=setup([])
        const a=new CombatActionModel({id:"c",sourceId:"cloak",name:"Плащ",type:"srd",actionSlot:"action",tags:["magicItem"],
            srd:{key:"adjust-hood",hood:kind,hoodUp:false}})
        actor.srd.wards={[kind+"Hood"]:"cloak"}
        actor.actions=[a]
        const app=new EncounterSimulatorApp()
        app.combatants=[actor,target]
        let n=0
        app.tools.invalidate=()=>n++
        const html=()=>app.renderActionDetails(a,0,0)
        const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:"0",spellChoice:"hoodUp"}})
        assert.match(html(),/data-spell-choice="hoodUp"/)
        edit("yes")
        edit("yes")
        edit("on")
        assert.equal(n,1)
        assert.match(html(),/value="yes" selected/)
        const data=JSON.parse(JSON.stringify(app.buildPreset()))
        const read=()=>readPreset(JSON.stringify(data),true).combatants[0]
        assert.ok(read().actions[0].srd.hoodUp && !actor.srd.wards[kind+"Up"])
        const source=data.combatants[0].actions[0]
        source.srd.hoodUp="true"
        assert.throws(read,/пресета/)
        source.srd.hoodUp=true
        source.srd.hood="bad"
        assert.throws(read,/пресета/)
        source.srd.hood=kind
        source.sourceId="other"
        assert.throws(read,/пресета/)
        edit("")
        assert.equal(n,2)
        assert.equal(a.srd.hoodUp,false)
    }
})

test("hand options and presets preserve an exact command, the eight directions and eligible objects",async()=>{
    const {verticalScene}=await import("./srd/vertical-scene.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const obj={name:'<strong>Сундук</strong>',weight:30,hp:15,ac:18}
    const tile=(id,props)=>({id,x:400,y:200,width:100,height:100,flags:{"rebreya-gen":{object:props}}})
    const c=verticalScene(["arcane-hand"],{tiles:[tile("box",obj),tile("paper",{weight:1})]})
    const app=new EncounterSimulatorApp()
    app.combatants=[c.actor,c.target]
    app.scene=c.state.scene
    const index=c.actor.actions.indexOf(c.action)
    const edit=value=>app.updateSpellChoice({value,dataset:{index:"0",actionIndex:String(index),spellChoice:"handMode"}})
    const html=()=>app.renderActionDetails(c.action,0,index)
    let count=0
    app.tools.invalidate=()=>count++
    for(const mode of ["","guard","grasp","fist","fist|tile:box","push",...["n","ne","e","se","s","sw","w","nw"].map(v=>"push|"+v)])
        assert.ok(html().includes('value="'+mode+'"'),mode)
    assert.ok(!html().includes(obj.name) && !html().includes("fist|tile:paper"))
    for(const v of ["bad","push|n|s","fist|tile:gone","fist|tile:paper","guard|e","grasp|","push|__proto__","fist|"])edit(v)
    assert.equal(count,0)
    edit("fist|tile:box")
    edit("fist|tile:box")
    assert.equal(count,1)
    assert.ok(html().includes('value="fist|tile:box" selected'))
    const data=JSON.parse(JSON.stringify(app.buildPreset()))
    const copy=()=>readPreset(JSON.stringify(data),true).combatants[0].actions[index].srd
    assert.equal(copy().objectId,"tile:box")
    const saved=data.combatants[0].actions[index].srd
    saved.objectId="tile:paper"
    assert.throws(copy,/пресета/)
    delete saved.objectId
    for(const bad of ["invalid","constructor",true,["push"]]){
        saved.handMode=bad
        assert.throws(copy,/пресета/)
    }
    edit("push|ne")
    assert.equal(c.action.srd.handMode,"push")
    assert.equal(c.action.srd.objectId,undefined)
    assert.equal(c.action.srd.handDirection,"ne")
    saved.handMode="push"
    saved.handDirection="north"
    assert.throws(copy,/пресета/)
    saved.handDirection="ne"
    assert.equal(copy().handDirection,"ne")
    saved.handSource="wrong"
    assert.throws(copy,/пресета/)
    edit("")
    assert.equal(c.action.srd.handMode,undefined)
    assert.equal(c.action.srd.handDirection,undefined)
})

test("movement gear shows an actual activation, retains the correct price and rejects altered preset costs",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {items}=await readPacks(["items"])
    const keys="ring-of-water-walking slippers-of-spider-climbing boots-of-speed winged-boots wings-of-flying potion-of-climbing".split(" ")
    const gear=keys.map((key,id)=>{
        const item=items.find(i=>i.system.identifier===key)
        item.id="gear"+id
        item._stats.compendiumSource="Compendium.dnd5e.items.Item."+item._id
        Object.assign(item.system,{equipped:true,attuned:true,identified:true})
        return item
    })
    const hero=imported({id:"hero",name:"hero",type:"character",items:gear,system:{attributes:{hp:{max:45,value:45}}}})
    const app=new EncounterSimulatorApp()
    app.combatants=[hero]
    const actions=hero.actions.filter(a=>a.tags.includes("magicItem"))
    assert.deepEqual(actions.map(a=>a.srd.key).sort(),["boots-of-speed","drink-potion","wings-of-flying"])
    for (const [i,key,slot,text] of [[2,"boots-of-speed","bonus",/100 раунд/],[4,"wings-of-flying","action",/60 фут/],
        [5,"drink-potion","action",/Атлетик/]]) {
        const a=actions.find(entry=>entry.srd.key===key)
        assert.equal(a.actionSlot,slot)
        assert.match(app.renderActionDetails(a,0,hero.actions.indexOf(a)),text)
        const raw=JSON.stringify({version:2,combatants:[hero]})
        const parsed=readPreset(raw,true).combatants[0].actions.find(e=>e.srd?.key===key)
        assert.equal(parsed.sourceId,"gear"+i)
        assert.equal(parsed.costs[0].cost,1)
        if(key==="drink-potion") continue
        for(const change of [b=>b.actionSlot=slot==="bonus"?"action":"bonus",b=>b.costs[0].cost=0,b=>b.sourceId="other",
            b=>b.srd.commandWord=!b.srd.commandWord]) {
            const bad=JSON.parse(raw)
            change(bad.combatants[0].actions.find(e=>e.srd?.key===key))
            assert.throws(()=>readPreset(JSON.stringify(bad),true))
        }
    }
})

test("dragon scale selection has ten choices, validates saved type and leaves an unknown dragon unset",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const armor={type:"equipment",name:"Чешуя",id:"mail",_stats:{compendiumSource:"Compendium.dnd5e.items.Item.tIwoSAGJlcuyiwaQ"},
        system:{type:{value:"medium",baseItem:"scalemail"},identifier:"dragon-scale-mail",attunement:"required",attuned:true,equipped:true}}
    const {actor,target}=setup([armor]),app=new EncounterSimulatorApp()
    app.combatants=[actor,target]
    let changes=0
    app.tools.invalidate=()=>++changes
    const change=value=>app.updateCombatant({value,dataset:{index:"0",combatantField:"resistanceArmor"}})
    const html=()=>app.renderCombatantDetails(actor,0)
    const w=actor.srd.wards?.resistanceArmor
    assert.match(html(),/Доспех из драконьей чешуи/)
    const options=html().match(/data-combatant-field="resistanceArmor"[^>]*>([\s\S]*?)<\/select>/)[1]
    assert.equal(options.match(/<option/g).length,11)
    assert.match(options,/Не задано/)
    assert.doesNotMatch(options,/к10/)
    const read=p=>readPreset(JSON.stringify(p),true).combatants[0].srd.wards.resistanceArmor
    assert.deepEqual(read(app.buildPreset()),w)
    change("fire")
    change("random")
    assert.equal(changes,0)
    app.progress.running=true
    change("red")
    app.progress.running=false
    assert.equal(changes,0)
    change("red")
    change("red")
    assert.equal(changes,1)
    assert.equal(w.type,"fire")
    assert.match(html(),/value="red" selected/)
    const p=JSON.parse(JSON.stringify(app.buildPreset()))
    assert.deepEqual(read(p),w)
    for(const patch of [{type:"cold"},{dragon:"yellow"},{mode:"automatic"},{rolled:"fire"},{sourceId:null}]){
        p.combatants[0].srd.wards.resistanceArmor={...w,...patch}
        assert.throws(()=>read(p),/пресета/)
    }
    change("unset")
    assert.equal(changes,2)
    assert.ok(!w.type)
    assert.deepEqual(read(app.buildPreset()),w)
    armor.flags={"rebreya-gen":{dragonType:"white"}}
    const fixed=setup([armor]).actor
    app.combatants[0]=fixed
    const locked=app.renderCombatantDetails(fixed,0)
    assert.doesNotMatch(locked,/data-combatant-field="resistanceArmor"/)
    assert.match(locked,/холод/i)
    change("red")
    assert.equal(fixed.srd.wards.resistanceArmor.type,"cold")
})
