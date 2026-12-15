import test from "node:test"
import assert from "node:assert/strict"
import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"

test("5e14 index contains each non-HB page once, with the correct book and variant",()=>{
    const ids=[92,161,214,213,167,162,163,164,165,215,83,166,103,169,78,102,82,207,171,285,172,173,175,174,176,178,177,179,181,187,217,85,80,84,182,206,183,86,184,218,188,185,204,216,168,170,81,186,79,189,192,193,191,223,278,280,281,293,292,286,294,295,291,287,296,298,282,299,300,301,304,302,303,307,309,310,290,289,297,283,305,306,288,311]
    assert.deepEqual(dndsuRaces.map(r=>r.id).sort(),ids.map(n=>"dndsu-"+n).sort())
    assert.equal(new Set(dndsuRaces.map(r=>r.url)).size,84)
    assert.equal(dndsuRaces.filter(r=>r.book==="MPMM").length,30)
    for (const r of dndsuRaces) {
        assert.match(r.url,/^https:\/\/dnd\.su\/(?:multiverse\/)?race\/\d+-/)
        assert.equal(r.id,"dndsu-"+r.url.match(/race\/(\d+)/)[1])
        assert.doesNotMatch(r.book,/HB|UA|PS:|2024/)
        assert.ok(r.name&&r.book&&r.size&&r.type&&Number.isFinite(r.speed.walk),r.id)
    }
})

test("VGM goblin and MPMM goblin are not mechanically interchangeable",()=>{
    const versions=dndsuRaces.filter(r=>r.name==="Гоблин")
    assert.deepEqual(versions.map(r=>r.book),["VGM","MPMM"])
    const fury=versions.map(r=>r.features.flatMap(f=>f.effects??[]).find(e=>e.key==="fury-small"))
    assert.deepEqual(fury.map(({amount,uses,recovery})=>[amount,uses,recovery]),[["level",1,"sr"],["pb","pb","lr"]])
    assert.equal(fury[1].oncePerTurn,true)
    assert.deepEqual(versions[0].asi,{dex:2,con:1})
    assert.equal(versions[0].senses.darkvision,60)
})

test("Dragonborn use their own damage, save, economy and resource rules",()=>{
    const dragon=dndsuRaces.find(r=>r.id==="dndsu-82")
    const variants=dragon.choices.find(c=>c.id==="variant").options
    assert.deepEqual(variants.map(v=>v.choices.find(c=>c.id==="color").options.length),[10,10,10,5,5,5])
    const breath=(x,color)=>variants[x].choices.find(c=>c.id==="color").options.find(o=>o.id===color)
    assert.deepEqual(breath(0,"green").resist,["poison"])
    assert.equal(breath(1,"green").resist?.length??0,0)
    assert.equal(breath(0,"green").effects[0].save,"con")
    assert.equal(breath(0,"black").effects[0].shape,"line")
    assert.equal(breath(3,"silver").effects[0].slot,"attack")
    assert.equal(breath(4,"amethyst").effects[0].damage,"force")
})

test("The options inside long articles survive extraction while embedded UA and HB stay excluded",()=>{
    const options=id=>dndsuRaces.find(r=>r.id==="dndsu-"+id).choices.find(c=>c.id==="variant").options
    assert.equal(options(81).length,7)
    assert.equal(options(79).length,8)
    assert.equal(options(83).length,4)
    assert.equal(options(78).length,4)
    assert.ok(options(79).some(o=>o.id==="pallid"))
    assert.doesNotMatch(JSON.stringify(dndsuRaces),/Лоргалан|Гругач|Авариэль|Бездны|Живой конструкт|Рождённый в пустыне/)
})
