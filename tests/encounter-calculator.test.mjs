import test from "node:test"
import assert from "node:assert/strict"

globalThis.foundry = { applications: { api: { ApplicationV2: class { render() {} } } } }
globalThis.Element = class {
  constructor(dataset) { this.dataset = dataset }
  closest() { return this }
  classList = { remove() {} }
}
const { RebreyaEncounterCalculatorApplication: Calculator, calculateEncounterDifficulty } = await import("../scripts/encounter-calculator.mjs")
const { FoundryActorAdapter } = await import("../scripts/foundry-actor-adapter.mjs")
const wolf = { documentName: "Actor", type: "npc", name: "Волк", uuid: "Actor.W", system: { details: { cr: { value: 0.25 }, xp: { value: 50 } } } }
const entry = (value, uuid = wolf.uuid, formula = "") => ({ uuid, quantity: { value, formula } })
async function setup(system) {
  const encounter = { documentName: "Actor", type: "encounter", uuid: "Actor.E", name: "Стая", system }
  const app = new Calculator()
  const warnings = [], handlers = {}
  globalThis.document = { createElement: () => ({ innerHTML: "", addEventListener(name, fn) { handlers[name] = fn } }) }
  globalThis.game = { actors: [encounter, wolf] }
  globalThis.ui = { notifications: { warn: message => warnings.push(message) } }
  globalThis.fromUuid = async uuid => game.actors.find(a => a.uuid === uuid)
  await app._renderHTML()
  const drop = (uuid = encounter.uuid) => handlers.drop({
    target: new Element({ dropTarget: "monster" }), preventDefault() {},
    dataTransfer: { getData: () => JSON.stringify({ uuid }) }
  })
  const add = () => handlers.click({ target: new Element({ action: "add-enemy-row" }), preventDefault() {} })
  return { app, warnings, drop, add }
}

test("dnd5e encounter uses one bulk read, resolved quantities, NPC XP and real actor rows", async () => {
  const members = [entry(3), entry(2, wolf.uuid, "1d4"), entry(0), entry(null, wolf.uuid, "1d6"), entry(4, "Actor.Missing")]
  const snapshot = structuredClone(members)
  let reads = 0
  const { app, warnings, drop } = await setup({
    members, async getMembers() { reads++; return members.slice(0, -1).map(m => ({ ...m, actor: wolf })) }
  })
  await drop()
  assert.equal(reads, 1)
  assert.deepEqual(members, snapshot)
  assert.equal(app.monsters.length, 1)
  assert.deepEqual(app.monsters.map(m => [m.name, m.actorUuid, m.count, m.cr]), [["Волк", wolf.uuid, 5, "1/4"]])
  assert.equal(calculateEncounterDifficulty({ party: [], monsters: app.monsters }).rewardXp, 250)
  assert.match(warnings.join(" "), /количеств/i)
  assert.match(warnings.join(" "), /недоступ/i)
  const result = await FoundryActorAdapter.fromCalculatorRows({ monsters: app.monsters })
  assert.equal(result.combatants[0].quantity, 5)
  assert.equal(result.combatants[0].baseId, wolf.uuid)
  assert.deepEqual(result.warnings, [])
})

test("name lookup applies encounter count and splits stacks without losing NPCs", async () => {
  const { app, warnings, drop, add } = await setup({ members: [entry(50)] })
  await drop(wolf.uuid)
  app.enemyNameQuery = "Стая"
  app.enemyCount = 2
  await add()
  assert.deepEqual(app.monsters.map(m => m.count), [99, 2])
  assert.equal(warnings.length, 0)
})

test("empty, unresolved and oversized encounters do not become a CR 0 enemy", async () => {
  for (const system of [{ members: [] }, { members: [entry(1), entry(1000000000)] },
    { members: [entry(1, "Actor.unknown")], getMembers: async () => { throw Error("unavailable") } }]) {
    const { app, warnings, drop } = await setup(system)
    await drop()
    assert.deepEqual(app.monsters, [])
    assert.ok(warnings.length)
  }
})

test("import never folds active combatants into excluded or ignored rows",async()=>{
  for(const flag of ["ignored","excluded"]){
    const { app, drop }=await setup({members:[entry(4)]})
    await drop(wolf.uuid)
    app.monsters[0][flag]=true
    await drop()
    assert.deepEqual(app.monsters.map(row=>[row.count,row[flag]]),[[1,true],[4,false]])
  }
})
