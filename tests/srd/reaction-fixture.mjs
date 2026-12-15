import assert from "node:assert/strict"
import {item} from "./device-fixture.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"

export const ring="ring-of-evasion",plate="dwarven-plate",shield="arrow-catching-shield"
export const activity=i=>Object.values(i.system.activities)[0]
export const main=i=>{
    i.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:i._stats.compendiumSource}}}
    delete i._stats
}
export function wear(key,change=()=>{},extras=[]) {
    const piece=item(key)
    piece.id="worn"
    const doc={type:"character",name:"person",id:"wearer",items:[piece,...extras],
        system:{details:{level:5},abilities:{dex:{mod:1,value:12},str:{mod:4,value:18}},
            attributes:{ac:{calc:"default"},prof:3,hp:{value:68,max:68},movement:{speeds:{walk:30}}}}}
    change(piece,piece.system,activity(piece),doc)
    const before=JSON.stringify(doc)
    const actor=imported(doc)
    assert.equal(JSON.stringify(doc),before)
    assert.ok(!actor.actions.some(a=>a.sourceId===piece.id && a.executable && !a.disabled))
    return actor
}
export const invalid=[
    i=>delete i._stats,(i,s)=>s.source.rules="2024",(i,s)=>s.quantity=0,(i,s)=>s.equipped=false,
    (i,s)=>s.magicAvailable=false,(i,s)=>s.identified=false,(i,s)=>s.type.value="wondrous"
]
export const invalidReaction=[(i,s,a)=>a.disabled=true,(i,s,a)=>a.activation.type="action",
    (i,s,a)=>a.activation.value=2,(i,s,a)=>a._id="bad",(i,s,a)=>a.type="attack"]
