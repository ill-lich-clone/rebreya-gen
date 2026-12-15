import test from "node:test"
import assert from "node:assert/strict"
import {d20Chance} from "../scripts/combat/roll-chance.mjs"

test("exact attack and saving throw probabilities match every pair of rolls, including fractional thresholds",()=>{
    for(const attack of [false,true]) for(let dc=-1;dc<=22;dc+=.5)
        for(const advantage of [false,true]) for (const disadvantage of [false,true]) {
            let n=0
            for (let i=1;i<=20;i++) for(let j=1;j<=20;j++) {
                const roll=advantage===disadvantage ? i : advantage ? Math.max(i,j) : Math.min(i,j)
                if (attack ? roll===20 || roll!==1 && roll>=dc : roll>=dc) n++
            }
            assert.equal(d20Chance(dc,{advantage,disadvantage},attack),n/400)
        }
    assert.equal(d20Chance(5,{autoFail:true}),0)
})
