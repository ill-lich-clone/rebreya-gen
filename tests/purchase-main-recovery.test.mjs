import assert from "node:assert/strict";
import test from "node:test";
import { PurchaseDraftStore } from "../scripts/purchase/purchase-draft-store.mjs";
import { PurchaseSettlementStore } from "../scripts/purchase/purchase-settlement-store.mjs";
import { addPurchaseItem, purchasePayloadFingerprint } from "../scripts/purchase/purchase-core.mjs";

globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } };
const { PurchaseWorkflow } = await import("../scripts/purchase/purchase-app.mjs");

const user = { id: "gm", isGM: true, active: true };
const uuid = "Item.missing";
function fixture({ api, read, lostSave = false, current=()=>user }) {
  const actor = { id: "hero", uuid: "Actor.hero", documentName: "Actor", type: "character",
    system: { currency: { gp: 25 } }, isOwner: true,
    flags: { "rebreya-gen": { purchaseDraft: addPurchaseItem({}, {
      documentName: "Item", uuid, name: "Товар", system: { price: { value: 2, denomination: "gp" } }
    }) } },
    async update(change) {
      if (lostSave && !change.flags["rebreya-gen"].purchaseDraft.pendingPurchase) {
        lostSave = false;
        throw new Error("lost draft save");
      }
      this.flags = structuredClone(change.flags);
    }
  };
  let state = { exhaustedItems: [uuid], stockAvailableUnits: { [uuid]: 1 } };
  const settlementStore = new PurchaseSettlementStore({
    settings: { get: () => state, set: (_m, _k, v) => { state = structuredClone(v); } },
    currentUserProvider: current, activeGMProvider: current,
    fromUuid: async id => id === actor.uuid ? actor : null, purchaseReceiptProvider: read
  });
  const store = new PurchaseDraftStore({ userProvider: current, delayMs: 1 });
  const workflow = new PurchaseWorkflow({ store, settlementStore, mainApi: { purchaseItemBasket: api } });
  workflow.selectActor(actor);
  return { workflow, actor, settlementStore, asLegacy: () => {
    for (const record of state.stockReservations) {
      delete record.actorId;
      delete record.fingerprint;
    }
  }, remaining: () => state.stockAvailableUnits[uuid] };
}

async function mainServices(t) {
  const main = new URL("../../rebreya-main/scripts/", import.meta.url);
  const { existsSync } = await import("node:fs");
  if (!existsSync(new URL("features/trading/purchase-basket-service.js", main))) return t.skip("Main absent");
  const { PurchaseBasketService } = await import(new URL("features/trading/purchase-basket-service.js", main));
  const { PurchaseBasketFoundryOperations } = await import(new URL("infrastructure/foundry/purchase-basket-operations.js", main));
  const { PurchaseBasketJournalRepository } = await import(new URL("infrastructure/foundry/purchase-basket-journal-repository.js", main));
  return { PurchaseBasketService, PurchaseBasketFoundryOperations, PurchaseBasketJournalRepository };
}

test("real Main and Gen restore the last copy exactly once on unavailable source or lost purchasing power", async t => {
  const services = await mainServices(t);
  if (!services) return;
  const { PurchaseBasketService, PurchaseBasketFoundryOperations, PurchaseBasketJournalRepository } = services;
  for (const code of ["source-unavailable", "insufficient-funds"]) {
    let state = { records: [] };
    const journal = new PurchaseBasketJournalRepository({ worldSettingMutationRepository: {
      readObject: () => state, replaceObject: (_, next) => { state = structuredClone(next); }
    } });
    const { workflow, actor, remaining, settlementStore } = fixture({
      api: request => service.commit(request, { requestedByUserId: user.id }), read: id => journal.find(id)
    });
    const operations = new PurchaseBasketFoundryOperations({
      gameProvider: () => ({ actors: new Map([[actor.id, actor]]) }),
      fromUuid: async () => {
        if (code === "source-unavailable") return null;
        actor.system.currency.gp = 0;
        return { documentName: "Item", uuid, toObject: () => ({ name: "Товар", type: "loot", system: {} }) };
      }
    });
    const service = new PurchaseBasketService({ journal, operations });
    await assert.rejects(workflow.purchase(), { code });
    assert.equal(workflow.editable, true);
    assert.equal(workflow.draft.rows[0].quantity, 1);
    assert.equal(remaining(), 1);
    await settlementStore.releasePurchase({ actor, transactionId: state.records[0].id });
    assert.equal(remaining(), 1);
  }
});

test("mismatched refusal, missing journal and missing active GM leave a timed out purchase frozen", async () => {
  let receipt;
  const { workflow, remaining, actor, settlementStore } = fixture({
    api: async () => { throw Object.assign(new Error("timeout"), { code: "socket-timeout" }); },
    read: () => receipt
  });
  await assert.rejects(workflow.purchase(), /timeout/u);
  const { transactionId, fingerprint } = workflow.draft.pendingPurchase;
  await assert.rejects(workflow.resetPendingPurchase());
  receipt = { id: transactionId, phase: "rejected-before-apply", terminal: true, fingerprint: "mismatch",
    request: { transactionId, actorId: actor.id, requestedByUserId: user.id, rows: workflow.draft.rows, fingerprint },
    result: { status: "rejected-before-apply", transactionId, actorId: actor.id } };
  await assert.rejects(workflow.resetPendingPurchase());
  assert.equal(remaining(), 0);
  settlementStore.reservePurchase = async () => { throw Object.assign(new Error("no GM"), { code: "gm-unavailable" }); };
  await assert.rejects(workflow.purchase(), /no GM/u);
  assert.equal(workflow.editable, false);
  assert.equal(workflow.draft.pendingPurchase.transactionId, transactionId);
});

test("lost draft save after stock restoration keeps retry local and releases only once", async () => {
  let calls = 0;
  const { workflow, remaining } = fixture({
    lostSave: true,
    api: async () => { calls++; throw Object.assign(new Error("compensated"), { code: "transaction-compensated" }); },
    read: id => {
      const { rows } = workflow.draft;
      const fingerprint = purchasePayloadFingerprint({ actorId: "hero", rows });
      return { id, fingerprint, phase: "compensated", terminal: true,
        request: { transactionId: id, actorId: "hero", rows, fingerprint, requestedByUserId: user.id },
        result: { status: "compensated", transactionId: id, actorId: "hero" } };
    }
  });
  await assert.rejects(workflow.purchase(), /lost draft save/u);
  assert.equal(remaining(), 1);
  await assert.rejects(workflow.purchase(), /отменена/u);
  assert.equal(workflow.editable, true);
  assert.equal(calls, 1);
  assert.equal(remaining(), 1);
});

test("a remote draft refresh during Main commit cannot clear a newer revision or another actor", async () => {
  const { actor, workflow } = fixture({ api: async () => {
    const draft = actor.flags["rebreya-gen"].purchaseDraft;
    draft.revision++;
    draft.rows[0].quantity = 7;
    workflow.selectActor(actor);
    return { status: "committed" };
  } });
  await assert.rejects(workflow.purchase());
  assert.equal(actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity, 7);
});

test("unavailable purchase API does not freeze a fresh draft or reserve any stock", async () => {
  const api = { purchaseItemBasket: async () => {} };
  const { actor, settlementStore, remaining } = fixture({ api: api.purchaseItemBasket });
  const workflow = new PurchaseWorkflow({ store: new PurchaseDraftStore({ userProvider: () => user }), settlementStore, mainApi: api });
  workflow.selectActor(actor);
  delete api.purchaseItemBasket;
  await assert.rejects(workflow.purchase(), /недоступ/u);
  assert.equal(workflow.editable, true);
  assert.equal(remaining(), 1);
});

test("a new reservation cannot be restored by an unrelated compensation or a failed write", async () => {
  const { workflow, remaining } = fixture({
    api: async () => { throw Error("unconfirmed"); },
    read: () => ({ id: "another", terminal: true, phase: "compensated", result: { status: "compensated" } })
  });
  await assert.rejects(workflow.purchase());
  assert.equal(workflow.editable, false);
  assert.equal(remaining(), 0);

  const second = fixture({ api: () => assert.fail("not reserved") });
  second.settlementStore.reservePurchase = async () => { throw Error("write response lost"); };
  await assert.rejects(second.workflow.purchase(), /write response lost/u);
  assert.equal(second.workflow.editable, false);
});

test("real Main and Gen retry a lost commit response and interrupted flag cleanup without a second charge", async t => {
  const services = await mainServices(t);
  if (!services) return;
  const { PurchaseBasketService, PurchaseBasketFoundryOperations, PurchaseBasketJournalRepository } = services;
  let state = { records: [] };
  let charges = 0, responseLost = true;
  const journal = new PurchaseBasketJournalRepository({ worldSettingMutationRepository: {
    readObject: () => state, replaceObject: (_, next) => { state = structuredClone(next); }
  } });
  const { actor, workflow, remaining } = fixture({
    read: id => journal.find(id), lostSave: true,
    api: async request => {
      const receipt = await service.commit(request, { requestedByUserId: user.id });
      if (responseLost) {
        responseLost = false;
        throw Object.assign(Error("timeout"), { code: "request-timeout" });
      }
      return receipt;
    }
  });
  const save = actor.update.bind(actor);
  actor.items = [];
  actor.createEmbeddedDocuments = async (type, items) => {
    assert.equal(type, "Item");
    const created = items.map(item => ({ ...item, id: "loot", uuid: actor.uuid + ".Item.loot", parent: actor }));
    actor.items.push(...created);
    return created;
  };
  actor.update = async patch => {
    if (patch.flags) return save(patch);
    charges++;
    for (const [key, value] of Object.entries(patch)) actor.system.currency[key.split(".").at(-1)] = value;
  };
  const operations = new PurchaseBasketFoundryOperations({
    gameProvider: () => ({ actors: new Map([[actor.id, actor]]) }),
    fromUuid: () => ({ documentName: "Item", uuid, toObject: () => ({ name: "Товар", type: "loot", system: {} }) })
  });
  const service = new PurchaseBasketService({ journal, operations });
  await assert.rejects(workflow.purchase(), /timeout/u);
  const transactionId = workflow.draft.pendingPurchase.transactionId;
  await assert.rejects(workflow.resetPendingPurchase(), /проведена/u);
  await assert.rejects(workflow.purchase(), /lost draft save/u);
  assert.equal((await workflow.purchase()).transactionId, transactionId);
  assert.deepEqual([actor.items.length, actor.items[0].system.quantity, charges, remaining()], [1, 1, 1, 0]);
  assert.equal(actor.system.currency.gp + 10 * actor.system.currency.pp, 23);
  assert.equal(workflow.draft.rows.length, 0);
  assert.equal(workflow.draft.pendingPurchase, null);
});

test("a committed receipt for another transaction cannot clear pending rows", async () => {
  const { workflow, remaining } = fixture({ api: () => ({ status: "committed", transactionId: "other" }) });
  await assert.rejects(workflow.purchase(), /подтверждена/u);
  assert.equal(workflow.editable, false);
  assert.equal(workflow.draft.rows.length, 1);
  assert.equal(remaining(), 0);
});

test("GM refusal before the initial reservation permits editing without calling Main", async () => {
  const { workflow, settlementStore, remaining } = fixture({ api: () => assert.fail("purchase called") });
  settlementStore.reservePurchase = async () => { throw Object.assign(Error("refused"), { code: "reservation-denied" }); };
  await assert.rejects(workflow.purchase(), /refused/u);
  assert.equal(workflow.editable, true);
  assert.equal(workflow.draft.rows[0].quantity, 1);
  assert.equal(remaining(), 1);
});

test("GM denies a retry after the first reservation request never reached the GM and another buyer took the last copy", async () => {
  const { workflow, settlementStore, actor } = fixture({ api: () => assert.fail("purchase called") });
  const reserve = settlementStore.reservePurchase.bind(settlementStore);
  settlementStore.reservePurchase = async () => { throw Object.assign(Error("timeout"), { code: "socket-timeout" }); };
  await assert.rejects(workflow.purchase(), /timeout/u);
  const pending = workflow.draft.pendingPurchase;
  assert.ok(pending);
  await assert.rejects(workflow.resetPendingPurchase(), /не подтверждён/u);
  const other = structuredClone(actor.flags["rebreya-gen"].purchaseDraft);
  other.pendingPurchase.transactionId = "other";
  actor.flags["rebreya-gen"].purchaseDraft = other;
  await reserve({ actor, transactionId: "other", rows: other.rows });
  actor.flags["rebreya-gen"].purchaseDraft = workflow.draft;
  settlementStore.reservePurchase = reserve;
  await assert.rejects(workflow.purchase(), { code: "reservation-denied" });
  assert.equal(workflow.editable, true);
  assert.equal(workflow.draft.rows[0].quantity, 1);
  assert.equal(settlementStore.load().stockAvailableUnits[uuid], 0);
});

test("real Main can prepare Gen's fractional GP rows with exact copper and the original journal fingerprint",async t=>{
  const services=await mainServices(t);
  if(!services) return;
  const {buildPurchasePayload,updatePurchaseRow}=await import("../scripts/purchase/purchase-core.mjs");
  const {isValidPurchaseBasketPayload}=await import("../../rebreya-main/scripts/application/purchase-basket-command.js");
  const {actor}=fixture({api:async()=>assert.fail("Only the prepare step runs here")});
  const item={documentName:"Item",uuid,name:"Товар",system:{price:{value:0.29,denomination:"gp"}},
    toObject:()=>({name:"Товар",type:"loot",system:{}})};
  const draft=updatePurchaseRow(addPurchaseItem({},item,{randomId:()=>"one"}),"one",{quantity:3});
  const payload=buildPurchasePayload(draft,{actorId:actor.id,transactionId:"penny"});
  assert.ok(isValidPurchaseBasketPayload(payload));
  assert.equal(purchasePayloadFingerprint(payload),purchasePayloadFingerprint({actorId:actor.id,rows:draft.rows}));
  const ops=new services.PurchaseBasketFoundryOperations({gameProvider:()=>({actors:new Map([[actor.id,actor]])}),fromUuid:async()=>item});
  const result=await ops.prepare(payload);
  assert.equal(result.totalPriceCopper,87);
  assert.equal(result.currency.afterCopper,2413);
  assert.equal(result.items[0].itemData.system.quantity,3);
  assert.deepEqual(draft.rows[0].unitPrice,{value:0.29,denomination:"gp"});
});

async function interruptedOrder(t,{capture=false,second=false}={}) {
  const services=await mainServices(t);
  if(!services) return;
  const {PurchaseBasketService,PurchaseBasketFoundryOperations,PurchaseBasketJournalRepository}=services;
  let state={records:[]},charges=0,submissions=0,buyer=user,reads=0;
  const journal=new PurchaseBasketJournalRepository({worldSettingMutationRepository:{
    readObject:()=>state,replaceObject:(_,next)=>{state=structuredClone(next)}
  }});
  const tx=fixture({
    current:()=>buyer,
    read:id=>{reads++;return journal.find(id)},
    api:async request=>{
      submissions++;
      const result=await service.commit(request,{requestedByUserId:buyer.id});
      if(submissions===1) throw Object.assign(Error("timeout"),{code:"request-timeout"});
      return result;
    }
  });
  const {actor,workflow,settlementStore}=tx;
  const update=actor.update.bind(actor);
  actor.items=[];
  actor.createEmbeddedDocuments=async(type,items)=>{
    const created=items.map((item,n)=>{
      const id=n ? "stack"+n : "loot";
      return {...item,id,uuid:actor.uuid+".Item."+id,parent:actor};
    });
    actor.items.push(...created);
    return created;
  };
  actor.update=async patch=>{
    if(patch.flags) return update(patch);
    charges++;
    for(const [key,value] of Object.entries(patch)) actor.system.currency[key.split(".").at(-1)]=value;
  };
  const operations=new PurchaseBasketFoundryOperations({
    gameProvider:()=>({actors:new Map([[actor.id,actor]])}),
    fromUuid:source=>({documentName:"Item",uuid:source,toObject:()=>({name:"Товар",type:"loot",system:{}})})
  });
  const service=new PurchaseBasketService({journal,operations});
  if(second) {
    const item={documentName:"Item",uuid:"Item.stack",name:"Два экземпляра",system:{price:{value:1,denomination:"gp"}}};
    await workflow.addItem(item);
    await workflow.updateRow(workflow.draft.rows.find(row=>row.sourceUuid===item.uuid).rowId,{quantity:2});
  }
  await assert.rejects(workflow.purchase(),/timeout/u);
  const id=workflow.draft.pendingPurchase.transactionId;
  const setting=()=>({key:"rebreya-main.purchaseBasketJournal",value:state});
  if(capture) await settlementStore.capturePurchaseOutcome(setting());
  return {...tx,id,setting,journal,reads:()=>reads,stats:()=>[charges,submissions,actor.items.length,tx.remaining()],
    transfer:()=>{buyer={...user,id:"replacement-gm"}},
    expire:async()=>{
      for(let i=0;i<65;i++) {
        const key="other-"+i;
        await journal.recordTerminal({id:key,phase:"committed",fingerprint:key,kind:"purchase-basket"},
          {status:"committed",transactionId:key,actorId:"other"});
      }
      assert.ok(!(await journal.find(id)));
    }};
}
test("a lost commit response followed by journal eviction cannot debit or deliver twice, even when the item was consumed",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  tx.actor.items=[];
  await tx.expire();
  await assert.rejects(tx.workflow.purchase(),{code:"purchase-unconfirmed"});
  assert.deepEqual(tx.stats(),[1,1,0,0]);
  assert.equal(tx.workflow.editable,false);
  assert.equal(tx.workflow.draft.pendingPurchase.transactionId,tx.id);
});
test("a replacement GM reconciles a committed receipt without calling Main again or returning stock",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  tx.transfer();
  assert.equal((await tx.workflow.purchase()).transactionId,tx.id);
  assert.equal(tx.workflow.draft.rows.length,0);
  assert.deepEqual(tx.stats(),[1,1,1,0]);
});
test("pending terminal proof survives 65 other receipts, a changed GM and loss of an issued Item",async t=>{
  const tx=await interruptedOrder(t,{capture:true});
  if(!tx) return;
  tx.actor.items=[];
  await tx.expire();
  tx.transfer();
  await assert.rejects(tx.workflow.resetPendingPurchase(),/проведена/u);
  const result=await tx.workflow.purchase();
  assert.equal(result.transactionId,tx.id);
  assert.equal(result.status,"committed");
  assert.equal(tx.workflow.draft.rows.length,0);
  assert.deepEqual(tx.stats(),[1,1,0,0]);
});
test("a journal update is only a hint, unrelated entries and mismatched actors, prices, authors or quantities do not unlock a draft",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  const store=tx.settlementStore;
  await store.capturePurchaseOutcome({key:"another",value:tx.setting().value});
  await store.capturePurchaseOutcome({key:tx.setting().key,value:{records:[{id:"other",phase:"committed",terminal:true}]}});
  assert.equal(tx.reads(),0);
  const forged=structuredClone(tx.setting());
  const live=tx.setting().value.records.at(-1),original=structuredClone(live);
  for(const change of [
    r=>r.result.actorId="not-hero",r=>r.request.requestedByUserId="not-the-buyer",r=>r.request.rows[0].quantity++,
    r=>r.request.rows[0].unitPrice.value++,r=>r.result.totalPriceCopper++,r=>r.terminal=false
  ]){
    Object.assign(live,structuredClone(original));
    change(live);
    await store.capturePurchaseOutcome(forged);
    if(live.terminal) await assert.rejects(tx.workflow.purchase(),{code:"purchase-unconfirmed"});
    assert.equal(tx.workflow.editable,false);
    assert.deepEqual(tx.stats(),[1,1,1,0]);
  }
})

test("a verified in-progress operation resumes only for its initiator, while a cached refusal can only release stock",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  const {actor,setting,workflow,settlementStore,id,remaining}=tx;
  const record=setting().value.records.at(-1);
  const request={actor,transactionId:id,rows:record.request.rows,checkout:true};
  record.terminal=false;
  record.phase="items-applied";
  delete record.result;
  assert.equal((await settlementStore.reservePurchase(request)).checkout,"submit");
  tx.transfer();
  await assert.rejects(settlementStore.reservePurchase(request),{code:"purchase-unconfirmed"});
  record.terminal=true;
  record.phase="compensated";
  record.result={transactionId:id,actorId:actor.id,status:"compensated"};
  await settlementStore.capturePurchaseOutcome({...setting(),value:JSON.stringify(setting().value)});
  await tx.expire();
  await assert.rejects(workflow.purchase(),{code:"reservation-released"});
  assert.equal(remaining(),1);
  assert.equal(workflow.editable,true);
  assert.equal(workflow.draft.rows.length,1);
  await settlementStore.releasePurchase(request);
  assert.equal(remaining(),1);
  assert.equal(tx.stats()[1],1);
});
test("a paid receipt cannot clear a later actor revision and repeated hook notifications write the retained result once",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  const {actor,workflow,setting,settlementStore}=tx;
  const revision=settlementStore.load().revision;
  await Promise.all([settlementStore.capturePurchaseOutcome(setting()),settlementStore.capturePurchaseOutcome(setting())]);
  assert.equal(settlementStore.load().revision,revision+1);
  assert.equal(tx.reads(),1);
  actor.flags["rebreya-gen"].purchaseDraft.revision++;
  actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity++;
  await assert.rejects(workflow.purchase(),{code:"purchase-unconfirmed"});
  assert.deepEqual(tx.stats(),[1,1,1,0]);
  assert.equal(actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity,2);
});

test("incomplete orders reject replaced, split, reassigned or consumed deliveries before resuming Main",async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  const {actor,setting,workflow,settlementStore,id}=tx;
  const record=setting().value.records.at(-1);
  const request={actor,transactionId:id,rows:record.request.rows,checkout:true};
  record.terminal=false;
  delete record.result;
  const first=actor.items[0];
  const other={...first,id:"other",uuid:actor.uuid+".Item.other"};
  const copy=()=>({...first,system:{...first.system},flags:structuredClone(first.flags)});
  for (const phase of ["items-applied","currency-applied","prepared"]) {
    if (phase==="prepared") actor.system.currency={gp:25};
    record.phase=phase;
    for (const change of ["split","quantity","source","row","replaced","missing"]) {
      const delivered=copy();
      actor.items=[delivered];
      const flag=delivered.flags["rebreya-main"].purchaseBasketTransaction;
      if(change==="quantity")delivered.system.quantity+=1;
      if(change==="source")flag.sourceUuid="Item.other";
      if(change==="row")flag.rowId="other";
      if(change==="split")actor.items.push(other);
      if(change==="missing")actor.items=[];
      if(change==="replaced")actor.items=[other];
      await assert.rejects(settlementStore.reservePurchase(request),{code:"purchase-unconfirmed"},phase+" "+change);
      assert.equal(workflow.editable,false);
      assert.equal(tx.remaining(),0);
    }
    actor.items=[first];
    assert.equal((await settlementStore.reservePurchase(request)).checkout,"submit");
  }
  assert.deepEqual(tx.stats(),[1,1,1,0]);
});

test("two documents from the same row never stand in for a missing second delivery",async t=>{
  const tx=await interruptedOrder(t,{second:true});
  if(!tx) return;
  const {actor,setting,settlementStore,id}=tx;
  const record=setting().value.records.at(-1);
  record.phase="items-applied";
  record.terminal=false;
  delete record.result;
  const request={actor,transactionId:id,rows:record.request.rows,checkout:true};
  const stack=actor.items.find(i=>i.system.quantity===2);
  assert.equal(record.itemUuids.length,2);
  assert.equal((await settlementStore.reservePurchase(request)).checkout,"submit");
  stack.system.quantity=1;
  actor.items=[stack,{...stack,id:"split",uuid:actor.uuid+".Item.split"}];
  await assert.rejects(settlementStore.reservePurchase(request),{code:"purchase-unconfirmed"});
  record.phase="prepared";
  delete record.itemUuids;
  actor.system.currency={gp:25};
  await assert.rejects(settlementStore.reservePurchase(request),{code:"purchase-unconfirmed"});
  actor.items=[];
  assert.equal((await settlementStore.reservePurchase(request)).checkout,"submit");
  assert.deepEqual(tx.stats(),[1,1,0,0]);
});

test("a legacy reservation uses a full terminal receipt and the saved pending draft, never a fresh submission", async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  tx.asLegacy();
  const record=tx.setting().value.records.at(-1);
  const original=structuredClone(record);
  tx.transfer();
  for(const invalidate of [
    r=>{r.request.requestedByUserId="replacement-gm"},
    r=>{r.result.actorId="someone-else"},
    r=>{r.request.rows[0].quantity++},
    r=>{r.request.rows[0].unitPrice.value++},
    r=>{r.fingerprint="unrelated"},
    r=>{r.terminal=false;r.phase="prepared";delete r.result}
  ]){
    Object.assign(record,structuredClone(original));
    invalidate(record);
    await assert.rejects(tx.workflow.purchase(),{code:"purchase-unconfirmed"});
    assert.equal(tx.workflow.editable,false);
  }
  Object.assign(record,original);
  assert.equal((await tx.workflow.purchase()).transactionId,tx.id);
  assert.equal(tx.workflow.draft.rows.length,0);
  assert.deepEqual(tx.stats(),[1,1,1,0]);
});

test("an unrelated wallet change during prepared cannot stand in for payment even if the new balance matches", async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  const {actor,id,workflow,settlementStore}=tx;
  const record=tx.setting().value.records.at(-1);
  record.terminal=false;
  record.phase="prepared";
  delete record.result;
  delete record.itemUuids;
  const request={actor,transactionId:id,checkout:true,rows:record.request.rows};
  for (const items of [actor.items,[]]) {
    actor.items=items;
    for(const gp of [23,21,-1,27]){
      actor.system.currency={gp};
      await assert.rejects(settlementStore.reservePurchase(request),{code:"purchase-unconfirmed"});
      assert.equal(workflow.editable,false);
    }
    actor.system.currency={gp:24,sp:10};
    assert.equal((await settlementStore.reservePurchase(request)).checkout,"submit");
  }
  assert.deepEqual(tx.stats(),[1,1,0,0]);
});

test("legacy reservations release once on a full refusal verified against the pending draft", async t=>{
  const tx=await interruptedOrder(t);
  if(!tx) return;
  tx.asLegacy();
  const record=tx.setting().value.records.at(-1);
  record.phase="rejected-before-apply";
  record.result={status:record.phase,actorId:tx.actor.id,transactionId:tx.id};
  await assert.rejects(tx.workflow.purchase(),{code:"reservation-released"});
  assert.equal(tx.workflow.editable,true);
  assert.equal(tx.remaining(),1);
  await tx.settlementStore.releasePurchase({actor:tx.actor,transactionId:tx.id});
  assert.equal(tx.remaining(),1);
  assert.equal(tx.stats()[1],1);
});
