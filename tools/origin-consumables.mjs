// Serial offline checks for every distinct spell offered by each consumable.
// The witness checks spending; the short fights need not select that spell.
import assert from "node:assert/strict"
import {pathToFileURL} from "node:url"
import {trialEnvironment} from "./origin-trials.mjs"
import {buildExample} from "./origin-builds.mjs"
import {featByHeading} from "../scripts/origins/feats.mjs"
import {spellStatus} from "../scripts/origins/coverage.mjs"
import {canPay,payCosts} from "../scripts/combat/resources.mjs"

function* recipes(options,kind){
    const feat=featByHeading.get(kind==="tattoo"?1643:760)
    const opts=buildExample(options,feat)
    const c=opts.choices
    const position=Object.keys(c).find(k=>c[k]===feat.id)
    assert.ok(position)
    const key=position+"-"+feat.id+"-"
    const select=choices=>({...opts,choices:{...c,...choices}})
    const seen=new Set()
    if(kind==="tattoo"){
        const source=key+"tattoo-1",copy=key+"copy-1"
        c[key+"worn"]="1"
        const fields=options(select({[source]:"copy"}))
        for(const {value:id} of fields.filter(o=>o.id.startsWith(key+"formula-"))){
            yield {id,opts:select({[source]:id})}
            seen.add(id)
        }
        assert.equal(seen.size,2)
        for(const {id} of fields.find(o=>o.id===copy).options){
            if(!seen.has(id))yield {id,opts:select({[source]:"copy",[copy]:id})}
            seen.add(id)
        }
    }else{
        const cls=key+"gem-1-class",spell=key+"gem-1-spell"
        c[key+"gems"]="1"
        for(const list of options(opts).find(o=>o.id===cls).options){
            const fields=options(select({[cls]:list.id}))
            for(const {id} of fields.find(o=>o.id===spell).options){
                if(!seen.has(id))yield {id,opts:select({[cls]:list.id,[spell]:id})}
                seen.add(id)
            }
        }
    }
}

export function checkConsumable({hero,sheet},kind,id){
    const items=sheet.items.filter(i=>i.flags?.["rebreya-gen"]?.origin?.[kind])
    assert.equal(items.length,1)
    const item=items[0],key="uses:"+item._id
    assert.equal(item.system.identifier,id)
    const status=spellStatus(id)?.status
    assert.ok(status,"Заклинание без статуса")
    const moves=hero.actions.filter(x=>x.sourceId===item._id && !x.disabled && x.executable)
    if(!moves.length){
        assert.ok(status==="sheet" || status==="manual","Нет боевого действия")
        return status
    }
    for(const move of moves){
        assert.ok(move.srd?.[kind] && !move.consumesSpellSlot)
        assert.ok(canPay(hero,move))
        assert.equal(hero.pools[key],1)
        const clone={pools:{...hero.pools}}
        payCosts(clone,move,()=>{})
        assert.deepEqual(clone.pools,{...hero.pools,[key]:0})
        assert.ok(moves.every(other=>!canPay(clone,other)),"После расхода доступно повторное применение")
    }
    return status
}

export async function runConsumables(kind,rounds){
    assert.ok(["gem","tattoo"].includes(kind))
    const {trial,options}=await trialEnvironment()
    const result={kind,rounds,passed:0,status:{},errors:[]}
    for(const {id,opts} of recipes(options,kind)){
        try{
            const status=checkConsumable(await trial(opts,rounds),kind,id)
            result.status[status]=(result.status[status]??0)+1
            result.passed++
        }catch(error){
            result.errors.push({id,reason:error.message.slice(0,145)})
        }
    }
    return result
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const [rounds="3",kind]=process.argv.slice(2)
    const result=await runConsumables(kind,Number(rounds))
    console.log(JSON.stringify(result))
    if(result.errors.length || !result.passed)process.exitCode=1
}
