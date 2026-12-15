import assert from "node:assert/strict"
import {check} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {setup} from "./duel.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"

check("standard Polymorph choices have the physical abilities, speeds and skills of their installed SRD monsters",async()=>{
    for(const [cr,name] of [[0,"Baboon"],["1/8","Mastiff"],["1/4","Wolf"],["1/2","Black Bear"],[1,"Brown Bear"],[2,"Giant Elk"],[7,"Giant Ape"]]) {
        const ctx=setup(["polymorph"])
        const actor=ctx.actor
        actor.cr=cr
        const source=await rawMonster(name)
        const original=await monster(name)
        assert.ok(resolveSrdAction(ctx))
        assert.equal(actor.strength,source.system.abilities.str.value,name)
        assert.deepEqual(actor.abilityMods,original.abilityMods,name)
        assert.equal(actor.srd.sizeRank,original.srd.sizeRank,name)
        assert.equal(actor.maxHP,original.maxHP,name)
        for (const key of ["walk","climb","fly","swim"]) assert.equal(actor.movement[key],original.movement[key],name+" "+key)
        for (const key of ["ath","acr","ste","prc"]) {
            assert.equal(actor.srd.skills[key].total,original.srd.skills[key].total,name+" "+key)
            assert.equal(actor.srd.skills[key].proficient,original.srd.skills[key].proficient,name+" "+key)
        }
    }
})
