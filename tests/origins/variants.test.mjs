import test from "node:test"
import assert from "node:assert/strict"

import {variantTrials} from "../../tools/origin-variants.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

test("Вложенные варианты проверяются по всем путям, включая общие, усиленные и унаследованные",()=>{
    const rows=[...variantTrials()]
    const count=filter=>rows.filter(filter).length
    assert.equal(count(({root})=>!!root.book),351)
    assert.equal(count(({root,enhanced})=>!!root.mainId && !enhanced),104)
    assert.equal(count(({enhanced})=>enhanced),18)
    assert.equal(count(({root})=>!!root.ix),652)
    assert.equal(count(({root})=>root===featByHeading.get(2540)),4)
    assert.equal(count(({root,choice})=>root.id==="dndsu-82" && choice.id==="color"),45)
    assert.equal(new Set(rows.map(v=>v.key)).size,rows.length)
})
