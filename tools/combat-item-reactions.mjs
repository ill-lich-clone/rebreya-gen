import assert from "node:assert/strict"
import {trial,opponent} from "./combat-origin-context.mjs"
import {push,save} from "../scripts/srd/core.mjs"
import {CombatActionModel} from "../scripts/combat-simulator.mjs"

export const reactionItems=new Set(["ring-of-evasion","dwarven-plate","arrow-catching-shield"])
export function checkReactions(doc,carrier) {
    const key=doc.system.identifier
    const plate=key==="dwarven-plate"
    const variants=[null,{equipped:false},{identified:false},{quantity:0},{magicAvailable:false}]
    if (!plate) variants.push({attuned:false})
    for (const patch of variants) {
        const user=carrier(doc,patch??{})
        const ally=opponent("ally",3)
        ally.team=user.team
        ally.currentHP=10
        const c=trial(user,[ally]),{target,sim,state,roller,roundStats}=c
        const incoming={...c,actor:target,action:{type:"save",tags:[]}}
        target.position.x=7
        if (key==="ring-of-evasion") {
            const use=()=>save(incoming,user,"dex",32)
            assert.equal(!!use(),!patch)
            assert.equal(!!use(),false)
            if (!patch) {
                assert.equal(user.pools["uses:"+doc._id],2)
                assert.equal(user.resourcesUsed,1)
            }
        } else if (plate) {
            if (!patch) assert.equal(user.AC,20)
            target.position.x=1
            push(incoming,user,15)
            assert.equal(user.position.x,patch?5:3)
        } else {
            if (!patch) assert.equal(user.AC,14)
            const arrow=new CombatActionModel({id:"arrow",name:"arrow",range:80,type:"attack",tags:["weaponAttack","ranged"],
                attackBonus:10,damageType:"piercing",damageFormula:"6"})
            // 5+10 misses only with both AC bonuses and a real interception.
            sim.resolveAttackDamage(state,target,ally,arrow,roller,roundStats)
            assert.equal(ally.currentHP,patch?4:10)
            assert.equal(user.currentHP,100)
        }
        assert.equal(user.reactionAvailable,!!patch)
        assert.equal(user.actionSlotsRemaining,1)
    }
    return plate ? "movement" : "defense"
}
