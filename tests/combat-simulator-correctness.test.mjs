import assert from "node:assert/strict";
import test from "node:test";
import {
  CombatActionModel,
  CombatantModel,
  DiceRoller,
  EncounterSimulator,
  SimulationOptions,
  SimulationState
} from "../scripts/combat-simulator.mjs";

function runOne(combatants, options = {}) {
  return new EncounterSimulator({
    combatants,
    options: {
      useInitiative: false,
      showDebugRun: true,
      maxRounds: 1,
      seed: "p0-correctness",
      ...options
    }
  }).runOnce(0);
}

function makeState(combatants, options = {}, rng = () => 0) {
  const simulator = new EncounterSimulator({ combatants, options });
  const state = new SimulationState({ combatants, options: simulator.options, rng, tacticalRng: rng });
  state.round = 1;
  return {
    simulator,
    state,
    roller: new DiceRoller(rng),
    roundStats: simulator.createRoundStats(state)
  };
}

function sequenceRng(values, fallback = 0) {
  let index = 0;
  const rng = () => values[index++] ?? fallback;
  rng.calls = () => index;
  return rng;
}

function harmlessAction(name = "Wait") {
  return new CombatActionModel({
    name,
    type: "attack",
    attackBonus: -99,
    damageFormula: "1",
    range: 5,
    tags: ["weaponAttack", "melee", "mwak"]
  });
}

test("EA-1 extra attack keeps one full action", () => {
  const extraAttack = new CombatActionModel({
    name: "Longsword (2 attacks)",
    type: "attack",
    attackBonus: 8,
    damageFormula: "1",
    attacks: [
      { name: "Longsword 1", attackBonus: 8, damageFormula: "1", tags: ["weaponAttack", "melee", "mwak"] },
      { name: "Longsword 2", attackBonus: 8, damageFormula: "1", tags: ["weaponAttack", "melee", "mwak"] }
    ],
    tags: ["weaponAttack", "melee", "mwak", "extraAttack"]
  });
  const fighter = new CombatantModel({
    name: "Fighter",
    team: "party",
    maxHP: 40,
    actions: [extraAttack]
  });

  assert.equal(extraAttack.attacks.length, 2);
  assert.equal(fighter.actionSlotsPerTurn, 1);
});

test("EA-2 extra attack cannot dash and attack in one turn", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 40,
      speed: 30,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Longsword (2 attacks)",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        attacks: [
          { name: "Longsword 1", attackBonus: 99, damageFormula: "1", tags: ["weaponAttack", "melee", "mwak"] },
          { name: "Longsword 2", attackBonus: 99, damageFormula: "1", tags: ["weaponAttack", "melee", "mwak"] }
        ],
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak", "extraAttack"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 40,
      speed: 0,
      position: { x: 13, y: 0 },
      actions: [harmlessAction("Club")]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[dash\] Fighter uses Dash/);
  assert.doesNotMatch(log, /\[attack\] Fighter -> Ogre/);
  assert.equal(result.enemies[0].currentHP, 40);
});

test("SLP-1 sleep never mutates hp or death state while unsupported", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 20,
      initiativeBonus: 20,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Sleep",
        type: "control",
        damageFormula: "100",
        targetCount: 20,
        range: 90,
        areaSize: 20,
        isAoE: true,
        aoeShape: "sphere",
        disabled: false,
        supportStatus: "supported",
        executable: true,
        tags: ["spell", "control", "sleep"]
      })]
    }),
    new CombatantModel({
      name: "Goblin",
      team: "enemy",
      maxHP: 10,
      position: { x: 5, y: 0 },
      actions: [harmlessAction("Scimitar")]
    })
  ]);

  assert.equal(result.enemies[0].currentHP, 10);
  assert.equal(result.enemies[0].dead, false);
  assert.match(result.warnings.join("\n"), /Sleep: unsupported/i);
});

test("DS-1 third success stabilizes", () => {
  const rng = sequenceRng([0.45, 0.45]);
  const hero = new CombatantModel({
    name: "Hero",
    team: "party",
    maxHP: 20,
    currentHP: 0,
    lifeState: "unstable",
    deathSuccesses: 2,
    actions: [harmlessAction()]
  });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([hero, enemy], { useDeathSaves: true }, rng);

  simulator.runTurn(state, hero, roller, roundStats);
  simulator.runTurn(state, hero, roller, roundStats);

  assert.equal(hero.lifeState, "stable");
  assert.equal(hero.deathSuccesses, 0);
  assert.equal(hero.deathFailures, 0);
  assert.equal(rng.calls(), 1);
});

test("DS-2 healing resets death saves", () => {
  const heal = new CombatActionModel({ name: "Healing Word", type: "heal", healingFormula: "1", range: 60 });
  const healer = new CombatantModel({ name: "Healer", team: "party", maxHP: 20, actions: [heal] });
  const hero = new CombatantModel({
    name: "Hero",
    team: "party",
    maxHP: 20,
    currentHP: 0,
    lifeState: "unstable",
    deathSuccesses: 2,
    deathFailures: 2,
    actions: [harmlessAction()]
  });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([healer, hero, enemy]);

  simulator.resolveHealing(state, healer, heal, roller, roundStats);

  assert.equal(hero.currentHP, 1);
  assert.equal(hero.lifeState, "active");
  assert.equal(hero.deathSuccesses, 0);
  assert.equal(hero.deathFailures, 0);
});

test("DS-3 all downed party gets its death-save turn", () => {
  const hero = new CombatantModel({
    name: "Hero",
    team: "party",
    maxHP: 20,
    currentHP: 0,
    lifeState: "unstable",
    actions: [harmlessAction()]
  });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const { simulator, state, roundStats } = makeState([hero, enemy], { useDeathSaves: true }, () => 0.999);

  assert.equal(simulator.getWinner(state), null);
  simulator.runTurn(state, hero, new DiceRoller(() => 0.999), roundStats);
  assert.equal(hero.currentHP, 1);
  assert.equal(hero.lifeState, "active");
});

test("DS-4 downed creatures remain in area membership", () => {
  const blast = new CombatActionModel({
    name: "Blast",
    type: "save",
    saveDC: 99,
    saveAbility: "dex",
    damageFormula: "1",
    targetCount: 20,
    range: 60,
    areaSize: 20,
    isAoE: true,
    aoeShape: "sphere",
    tags: ["aoe"]
  });
  const caster = new CombatantModel({ name: "Caster", team: "enemy", maxHP: 20, position: { x: 0, y: 0 }, actions: [blast] });
  const standing = new CombatantModel({ name: "Standing", team: "party", maxHP: 10, position: { x: 5, y: 0 }, actions: [harmlessAction()] });
  const downed = new CombatantModel({
    name: "Downed",
    team: "party",
    maxHP: 10,
    currentHP: 0,
    lifeState: "unstable",
    position: { x: 5, y: 1 },
    actions: [harmlessAction()]
  });
  const { simulator, state, roller, roundStats } = makeState([caster, standing, downed], { useDeathSaves: true });

  simulator.resolveOffense(state, caster, blast, roller, roundStats);

  assert.equal(standing.currentHP, 9);
  assert.equal(downed.deathFailures, 1);
});

test("DS-5 stable survivors are not TPK", () => {
  const stable = new CombatantModel({
    name: "Stable Hero",
    team: "party",
    maxHP: 1,
    currentHP: 0,
    lifeState: "stable",
    actions: [harmlessAction()]
  });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const result = runOne([stable, enemy], { useDeathSaves: true });

  assert.equal(result.winner, "enemy");
  assert.equal(result.winnerReason, "partyIncapacitated");
  assert.equal(result.tpk, false);
  assert.equal(result.party[0].survived, true);
});

test("DS-6 all dead is TPK", () => {
  const dead = new CombatantModel({
    name: "Dead Hero",
    team: "party",
    maxHP: 1,
    currentHP: 0,
    lifeState: "dead",
    dead: true,
    actions: [harmlessAction()]
  });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const result = runOne([dead, enemy], { useDeathSaves: true });

  assert.equal(result.winner, "enemy");
  assert.equal(result.winnerReason, "partyEliminated");
  assert.equal(result.tpk, true);
  assert.equal(result.party[0].dead, true);
});

test("DS-7 deathMode is not an inert option", () => {
  const options = new SimulationOptions({ deathMode: "full" });

  assert.equal(Object.hasOwn(options, "deathMode"), false);
  assert.match(options.warnings.join("\n"), /deathMode.*ignored/i);
});

test("UTIL-1 unsupported utility cannot resolve as attack", () => {
  const utility = new CombatActionModel({
    name: "Water Walk",
    type: "utility",
    disabled: false,
    supportStatus: "supported",
    executable: true,
    spellLevel: 3,
    consumesSpellSlot: true,
    range: 30,
    tags: ["spell", "utility", "unsupported"]
  });
  const caster = new CombatantModel({
    name: "Caster",
    team: "party",
    maxHP: 20,
    position: { x: 0, y: 0 },
    spellSlots: { 3: { value: 1, max: 1 } },
    actions: [utility]
  });
  const target = new CombatantModel({ name: "Target", team: "enemy", maxHP: 20, AC: 1, position: { x: 1, y: 0 }, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([caster, target]);

  simulator.runTurn(state, caster, roller, roundStats);

  assert.equal(simulator.isActionAvailable(utility, state.options, caster), false);
  assert.equal(caster.spellSlots[3].value, 1);
  assert.equal(target.currentHP, 20);
});

test("UTIL-2 disabling every action does not invent fallback attack", () => {
  const result = runOne([
    new CombatantModel({
      name: "Idle",
      team: "party",
      maxHP: 20,
      abilityMods: { str: 99 },
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({ name: "Disabled Sword", disabled: true, damageFormula: "100", attackBonus: 99 })]
    }),
    new CombatantModel({ name: "Target", team: "enemy", maxHP: 20, AC: 1, position: { x: 1, y: 0 }, actions: [harmlessAction()] })
  ]);

  const log = result.debugLog.join("\n");
  assert.doesNotMatch(log, /\[attack\] Idle -> Target/);
  assert.equal(result.enemies[0].currentHP, 20);
  assert.equal(result.party[0].actionUses.Dodge, 1);
});

test("TARGET-1 non-AoE targetCount resolves distinct targets", () => {
  const chain = new CombatActionModel({
    name: "Twin Bolt",
    type: "save",
    saveDC: 99,
    saveAbility: "dex",
    damageFormula: "1",
    targetCount: 2,
    range: 60
  });
  const caster = new CombatantModel({ name: "Caster", team: "party", maxHP: 20, position: { x: 0, y: 0 }, actions: [chain] });
  const first = new CombatantModel({ name: "First", team: "enemy", maxHP: 10, position: { x: 5, y: 0 }, actions: [harmlessAction()] });
  const second = new CombatantModel({ name: "Second", team: "enemy", maxHP: 10, position: { x: 5, y: 1 }, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([caster, first, second]);

  simulator.resolveOffense(state, caster, chain, roller, roundStats);

  assert.equal(first.currentHP, 9);
  assert.equal(second.currentHP, 9);
});

test("TARGET-2 attack target count does not multiply attack parts", () => {
  const twinStrike = new CombatActionModel({
    name: "Twin Strike",
    type: "attack",
    attackBonus: 99,
    damageFormula: "1",
    targetCount: 2,
    range: 60,
    attacks: [
      { name: "Strike 1", attackBonus: 99, damageFormula: "1", range: 60, tags: ["ranged", "rwak"] },
      { name: "Strike 2", attackBonus: 99, damageFormula: "1", range: 60, tags: ["ranged", "rwak"] }
    ],
    tags: ["ranged", "rwak"]
  });
  const attacker = new CombatantModel({ name: "Attacker", team: "party", maxHP: 20, position: { x: 0, y: 0 }, actions: [twinStrike] });
  const first = new CombatantModel({ name: "First", team: "enemy", maxHP: 10, AC: 1, position: { x: 5, y: 0 }, actions: [harmlessAction()] });
  const second = new CombatantModel({ name: "Second", team: "enemy", maxHP: 10, AC: 1, position: { x: 5, y: 1 }, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([attacker, first, second], { showDebugRun: true }, () => 0.5);

  simulator.resolveOffense(state, attacker, twinStrike, roller, roundStats);

  assert.equal((state.log.join("\n").match(/\[attack\] Attacker ->/g) ?? []).length, 2);
  assert.equal(first.currentHP, 9);
  assert.equal(second.currentHP, 9);
});

test("SLOT-1 undeclared upcast does not consume higher slot", () => {
  const spell = new CombatActionModel({
    name: "Static Spell",
    type: "damage",
    damageFormula: "1",
    spellLevel: 1,
    consumesSpellSlot: true,
    range: 60,
    tags: ["spell"]
  });
  const caster = new CombatantModel({
    name: "Caster",
    team: "party",
    maxHP: 20,
    spellSlots: { 1: { value: 0, max: 1 }, 2: { value: 1, max: 1 } },
    actions: [spell]
  });
  const target = new CombatantModel({ name: "Target", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const { simulator, state } = makeState([caster, target]);

  assert.equal(simulator.isActionAvailable(spell, state.options, caster), false);
  assert.equal(caster.spellSlots[2].value, 1);
});

test("SLOT-2 declared upcast uses consumed level", () => {
  const bless = new CombatActionModel({
    name: "Bless",
    type: "effect",
    spellLevel: 1,
    consumesSpellSlot: true,
    targetCount: 3,
    targetMode: "allies",
    range: 30,
    tags: ["spell", "effect", "concentration", "bless"],
    effect: {
      kind: "bless",
      concentration: true,
      targetTeam: "allies",
      attackBonusFormula: "1d4",
      saveBonusFormula: "1d4",
      upcastTargets: true
    }
  });
  const caster = new CombatantModel({
    name: "Cleric",
    team: "party",
    maxHP: 20,
    spellSlots: { 1: { value: 0, max: 1 }, 2: { value: 1, max: 1 } },
    actions: [bless]
  });
  const allies = Array.from({ length: 4 }, (_entry, index) => new CombatantModel({
    name: `Ally ${index + 1}`,
    team: "party",
    maxHP: 20,
    actions: [harmlessAction()]
  }));
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 20, actions: [harmlessAction()] });
  const { simulator, state, roller } = makeState([caster, ...allies, enemy]);

  simulator.resolveEffectAction(state, caster, bless, roller);

  const blessed = [caster, ...allies].filter(actor => actor.activeEffects.some(effect => effect.kind === "bless"));
  assert.equal(blessed.length, 4);
  assert.equal(caster.spellSlots[2].value, 0);
  assert.equal(Object.entries(caster.resourceUses).some(([label, count]) => /2/.test(label) && count === 1), true);
  assert.equal(bless.supportStatus, "supported");
  assert.equal(bless.executable, true);
});

test("FF-1 raw area membership includes allies", () => {
  const fireball = new CombatActionModel({
    name: "Fireball",
    type: "save",
    saveDC: 99,
    saveAbility: "dex",
    damageFormula: "1",
    targetCount: 1,
    range: 60,
    areaSize: 30,
    isAoE: true,
    aoeShape: "sphere",
    tags: ["spell", "aoe"]
  });
  const caster = new CombatantModel({ name: "Caster", team: "party", maxHP: 20, position: { x: 0, y: 0 }, actions: [fireball] });
  const ally = new CombatantModel({ name: "Ally", team: "party", maxHP: 10, position: { x: 5, y: 0 }, actions: [harmlessAction()] });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy", maxHP: 10, position: { x: 5, y: 1 }, actions: [harmlessAction()] });
  const { simulator, state, roller, roundStats } = makeState([caster, ally, enemy], { showDebugRun: true });

  simulator.resolveOffense(state, caster, fireball, roller, roundStats);

  assert.equal(caster.currentHP, 19);
  assert.equal(ally.currentHP, 9);
  assert.equal(enemy.currentHP, 9);
  assert.match(state.log.join("\n"), /friendly fire: Caster, Ally/i);
});

test("FF-2 equivalent safe placement is preferred", () => {
  const burst = new CombatActionModel({
    name: "Burst",
    type: "save",
    saveDC: 99,
    saveAbility: "dex",
    damageFormula: "1",
    targetCount: 20,
    range: 90,
    areaSize: 10,
    isAoE: true,
    aoeShape: "sphere",
    tags: ["spell", "aoe"]
  });
  const caster = new CombatantModel({ name: "Caster", team: "party", maxHP: 20, position: { x: 0, y: 0 }, actions: [burst] });
  const unsafeEnemy = new CombatantModel({ name: "Unsafe Enemy", team: "enemy", maxHP: 10, position: { x: 6, y: 0 }, actions: [harmlessAction()] });
  const ally = new CombatantModel({ name: "Ally", team: "party", maxHP: 10, position: { x: 6, y: 1 }, actions: [harmlessAction()] });
  const safeEnemy = new CombatantModel({ name: "Safe Enemy", team: "enemy", maxHP: 10, position: { x: 6, y: 6 }, actions: [harmlessAction()] });
  const { simulator, state } = makeState([caster, unsafeEnemy, ally, safeEnemy]);

  const targets = simulator.chooseTargets(state, caster, burst);

  assert.deepEqual(targets.map(target => target.name), ["Safe Enemy"]);
});

test("DODGE-1 dodge grants Dexterity-save advantage", () => {
  const rng = sequenceRng([0, 0.9]);
  const blast = new CombatActionModel({ name: "Blast", type: "save", saveDC: 15, saveAbility: "dex", damageFormula: "10", range: 60 });
  const caster = new CombatantModel({ name: "Caster", team: "enemy", maxHP: 20, actions: [blast] });
  const target = new CombatantModel({
    name: "Dodger",
    team: "party",
    maxHP: 20,
    speed: 30,
    saveBonuses: { dex: 0 },
    actions: [harmlessAction()]
  });
  const { simulator, state, roundStats } = makeState([caster, target], { useAdvantage: true }, rng);

  simulator.tryDodge(state, target);
  simulator.resolveSaveDamage(state, caster, target, blast, new DiceRoller(rng), roundStats);

  assert.equal(rng.calls(), 2);
  assert.equal(target.currentHP, 20);
});

test("HP-1 clone preserves starting current HP", () => {
  const combatant = new CombatantModel({ name: "Wounded", maxHP: 20, currentHP: 7, actions: [harmlessAction()] });

  assert.equal(combatant.cloneForRun().currentHP, 7);
});

function recoveryTurn({condition="stunned",ready=false,useRecharge=true,die=6,change=()=>{}}={}) {
  const monster=new CombatantModel({id:"monster",team:"enemy",maxHP:40,legendaryActionsMax:3,
    legendaryActionsRemaining:0,actions:["first","second"].map(id=>new CombatActionModel({
      ...harmlessAction(id),id,recharge:5,rechargeKey:"shared",rechargeCharged:ready}))})
  const hero=new CombatantModel({id:"hero",team:"party",maxHP:20})
  if(condition==="confusion") monster.srdEffects=[{key:"confusion"}]
  else if(condition==="skip") monster.activeEffects=[{kind:"skip-turn",label:"skip",durationRounds:1}]
  else monster.conditions.push({id:condition})
  change(monster)
  const {simulator,state,roller,roundStats}=makeState([hero,monster],{useRecharge})
  let rolls=0
  roller.die=n=>n===6?(++rolls,die):n===10?4:1
  simulator.runTurn(state,monster,roller,roundStats)
  return {monster,rolls}
}

test("start-of-turn recharge and legendary budget survive incapacity, confusion and skipped actions",()=>{
  for (const condition of ["stunned","paralyzed","unconscious","confusion","skip"]) {
    for(const die of [4,5,6]) {
      const {monster,rolls}=recoveryTurn({condition,die})
      assert.equal(rolls,1,condition)
      assert.equal(monster.legendaryActionsRemaining,3,condition)
      assert.deepEqual(monster.actions.map(a=>a.rechargeCharged),[die>=5,die>=5])
      assert.deepEqual(monster.actionUses,{})
    }
  }
})

test("ready abilities and disabled recharge spend no dice, dead or uninvolved actors recover nothing",()=>{
  for(const options of [{ready:true},{useRecharge:false}]){
    const {monster,rolls}=recoveryTurn(options)
    assert.equal(rolls,0)
    assert.equal(monster.legendaryActionsRemaining,3)
    assert.ok(monster.actions.every(a=>a.rechargeCharged===!!options.ready))
  }
  for(const delta of [{dead:true,currentHP:0,lifeState:"dead"},{engaged:false},{currentHP:0,lifeState:"stable"}]){
    const {monster,rolls}=recoveryTurn({change:m=>Object.assign(m,delta)})
    assert.equal(rolls,0)
    assert.equal(monster.legendaryActionsRemaining,0)
    assert.ok(monster.actions.every(a=>!a.rechargeCharged))
  }
})
