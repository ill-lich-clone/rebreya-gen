// Stable tie breaking uses the earliest global run index, even if another worker finished first.
const percent = (n,total) => total ? n/total*100 : 0
const avg = (n,total) => total ? n/total : 0
function count(map,key,amount,index,order=0) {
    const row = map.get(key) ?? {key,count:0,index,order}
    if (index < row.index) Object.assign(row,{index,order})
    row.count += amount
    map.set(key,row)
}
function top(map,n=8,key="name") {
    return [...map.values()].sort((a,b)=>b.count-a.count || a.index-b.index || a.order-b.order)
        .slice(0,n).map(row=>({[key]:row.key,count:row.count}))
}
function addFighter(group,c,index,order) {
    let r=group.get(c.baseId)
    if (!r) {
        r={id:c.baseId,name:c.name,index,order,min:Infinity,max:0,n:0,hp:0,lost:0,survived:0,safe:0,drops:0,deaths:0,
            damageDealt:0,damageTaken:0,healingDone:0,resourcesUsed:0,turns:0}
        group.set(c.baseId,r)
    }
    if (index < r.index) Object.assign(r,{name:c.name,index,order})
    r.min=Math.min(r.min,c.currentHP)
    r.max=Math.max(r.max,c.currentHP)
    r.n++
    r.hp+=c.currentHP
    r.lost+=Math.max(0,(c.initialHP ?? c.maxHP)-c.currentHP)
    r.survived+=Number(c.survived)
    r.safe+=Number(c.survived&&!c.fellToZero)
    r.drops+=Number(c.fellToZero)
    r.deaths+=Number(c.dead)
    if (c.ammunition) for (const [kind,stock] of Object.entries(c.ammunition)) {
        const counts=(r.ammunition??={})[kind]??={label:stock.label,formula:stock.formula,n:0,initial:0,fired:0,left:0,empty:0}
        counts.n++
        counts.initial+=stock.initial
        counts.fired+=stock.fired
        counts.left+=stock.remaining
        counts.empty+=Number(stock.remaining===0)
    }
    for(const k of ["damageDealt","damageTaken","healingDone","resourcesUsed","turns"]) r[k]+=c[k] || 0
}
function ammunitionSummary(stocks) {
    const rows={}
    for (const [kind,s] of Object.entries(stocks)) {
        rows[kind]={label:s.label,formula:s.formula,samples:s.n,averageInitial:s.initial/s.n,averageFired:s.fired/s.n,
            averageRemaining:s.left/s.n,emptyRate:percent(s.empty,s.n)}
    }
    return rows
}
function fighters(group) {
    return [...group.values()].sort((a,b)=>b.damageDealt/b.n-a.damageDealt/a.n || a.index-b.index || a.order-b.order)
        .map(r=>({id:r.id,name:r.name,averageRemainingHP:r.hp/r.n,averageHpLost:r.lost/r.n,
            minFinalHP:r.min,maxFinalHP:r.max,survivalRate:percent(r.survived,r.n),dropRate:percent(r.drops,r.n),
            deathRate:percent(r.deaths,r.n),survivedCount:r.survived,survivedNoDropCount:r.safe,
            averageDamageDealt:r.damageDealt/r.n,averageDamageTaken:r.damageTaken/r.n,
            ...(r.ammunition && {ammunition:ammunitionSummary(r.ammunition)}),
            averageHealingDone:r.healingDone/r.n,averageResourcesUsed:r.resourcesUsed/r.n,averageTurns:r.turns/r.n,samples:r.n}))
}

function addSummon(table,c,index,order) {
    const owned=c.beforeLoss ?? c
    const key=owned.team+"/"+c.summonSource+"/"+c.summonProfile
    let r=table.get(key)
    if (!r) {
        r={key,index,order,name:c.name,team:owned.team,source:c.summonSource,profile:c.summonProfile,
            count:0,turns:0,damageDealt:0,damageTaken:0,healingDone:0}
        table.set(key,r)
    }
    if (index<r.index) Object.assign(r,{index,order,name:c.name})
    ++r.count
    if (c.beforeLoss) {
        r.hostile??={team:c.team,count:0,turns:0,damageDealt:0,damageTaken:0,healingDone:0}
        ++r.hostile.count
    }
    if (c.suppressed) {
        const side=c.beforeLoss ? r.hostile : r
        side.suppressed=(side.suppressed??0)+1
    }
    for(const k of ["turns","damageDealt","damageTaken","healingDone"]) {
        r[k]+=owned[k]
        if(c.beforeLoss) r.hostile[k]+=c[k]-owned[k]
    }
}
function summonStats(map) {
    return [...map.values()].sort((a,b)=>b.count-a.count || a.index-b.index || a.order-b.order || a.key.localeCompare(b.key))
        .map(({key,index,order,...stats})=>stats.hostile?{...stats,hostile:{...stats.hostile}}:stats)
}

export class SeriesStats {
    constructor(requested,options,{score,danger,Summary}) {
        Object.assign(this,{requested,options,score,danger,Summary})
        for(const field of ["party","enemy","warnings","deaths","drops","actions","resources","durations","examples","ratios"]) this[field]=new Map()
        this.rounds=[]
        this.bestScore=-Infinity
        this.best=this.loss=this.timeout=Infinity
        this.totals={completed:0,partyWins:0,enemyWins:0,timeouts:0,roundLimits:0,bothSidesOut:0,noContact:0,
            resolvedInThreeOrFour:0,beyondTen:0,anyPartySurvived:0,noDeaths:0,noDrops:0,tpk:0}
        this.survivors=this.dropCount=this.deathCount=this.roundCount=this.partyUsed=this.winsUsed=this.enemyUsed=0
    }
    add(result,index) {
        const t=this.totals
        const win=result.winner==="party"
        t.completed++
        t.partyWins+=Number(win)
        t.enemyWins+=Number(result.winner==="enemy")
        t.noContact+=Number(result.winner==="noContact")
        if (result.timeout) {
            t.timeouts++
            if (result.winnerReason==="bothSidesOut") t.bothSidesOut++
            else {
                t.roundLimits++
                this.timeout=Math.min(index,this.timeout)
            }
        }
        if (result.rounds>10) t.beyondTen++
        if ((win || result.winner==="enemy") && (result.rounds===3 || result.rounds===4)) t.resolvedInThreeOrFour++
        t.tpk+=Number(!!result.tpk)
        const score=this.score(result)
        if (score>this.bestScore || score===this.bestScore && index<this.best) {
            this.best=index
            this.bestScore=score
        }
        if (result.winner==="enemy") this.loss=Math.min(index,this.loss)
        this.roundCount+=result.rounds
        count(this.durations,result.rounds,1,index)
        count(this.examples,result.winner+"-"+result.rounds,1,index)
        let alive=0,drop=0,dead=0,hp=0,max=0,a=0,r=0
        for(const team of ["party","enemy"]) {
            const rows=team==="party"?result.party:result.enemies
            for(let i=0;i<rows.length;i++) {
                const c=rows[i]
                if (c.summonSource) {
                    addSummon(this.summoned??=new Map(),c,index,i)
                    continue
                }
                addFighter(this[team],c,index,i)
                if (team==="party") {
                    alive+=Number(c.survived)
                    drop+=Number(c.fellToZero)
                    dead+=Number(c.dead)
                    hp+=c.currentHP
                    max+=c.maxHP
                    this.partyUsed+=c.resourcesUsed
                    if(win) this.winsUsed+=c.resourcesUsed
                    if(c.dead) count(this.deaths,c.name,1,index,i)
                    if(c.fellToZero) count(this.drops,c.name,1,index,i)
                } else this.enemyUsed+=c.resourcesUsed
                for(const [name,value] of Object.entries(c.actionUses)) count(this.actions,name,value,index,a++)
                for(const [name,value] of Object.entries(c.resourceUses)) count(this.resources,name,value,index,r++)
            }
        }
        if (result.summons) for (const [i,c] of result.summons.entries())
            addSummon(this.summoned??=new Map(),c,index,result.enemies.length+i)
        this.ratios.set(max,(this.ratios.get(max)??0)+hp)
        t.anyPartySurvived+=Number(alive>0)
        t.noDeaths+=Number(dead===0)
        t.noDrops+=Number(drop===0)
        this.survivors+=alive
        this.deathCount+=dead
        this.dropCount+=drop
        result.warnings.forEach((w,i)=>count(this.warnings,w,1,index,i))
        result.roundStats.forEach((entry,i)=>{
            const row=this.rounds[i]??={n:0,partyDamage:0,enemyDamage:0,aliveParty:0,aliveEnemies:0,firstPartyDrop:0}
            row.n++
            for(const k of ["partyDamage","enemyDamage","aliveParty","aliveEnemies","firstPartyDrop"]) row[k]+=Number(entry[k])||0
        })
    }
    get typical() {
        return [...this.examples.values()].sort((a,b)=>b.count-a.count||a.index-b.index)[0]?.index
    }
    summary() {
        const t=this.totals, n=t.completed
        const hist=[...this.durations.values()].sort((a,b)=>a.key-b.key)
        function nth(i) {
            for(const row of hist) if ((i-=row.count)<0) return row.key
            return 0
        }
        const minRounds=hist[0]?.key??0,maxRounds=hist.at(-1)?.key??0
        const warnings=new Map(this.warnings)
        if(n && n<100) count(warnings,"Слишком мало прогонов для стабильной статистики",1,Infinity)
        const empty={name:"",count:0}
        const danger=this.danger({partyWinRate:percent(t.partyWins,n),tpkRate:percent(t.tpk,n),deathRate:percent(n-t.noDeaths,n),
            dropRate:percent(n-t.noDrops,n),averageRemainingHpRatio:avg([...this.ratios].sort(([a],[b])=>a-b).reduce((s,[max,hp])=>s+avg(hp,max),0),n),
            durationSpread:maxRounds-minRounds,timeoutRate:percent(t.timeouts+t.noContact,n)})
        danger.rated=t.partyWins+t.enemyWins>0
        if(!danger.rated) Object.assign(danger,{
            label:n && t.noContact===n?"Нет контакта":"Без победителя",score:0,instability:0,notes:[]
        })
        if(!this.options.useDeathSaves) danger.notes=danger.notes.filter(note=>!note.startsWith("TPK"))
        return new this.Summary({requestedIterations:this.requested,...t,
            partyWinRate:percent(t.partyWins,n),enemyWinRate:percent(t.enemyWins,n),timeoutRate:percent(t.timeouts,n),
            roundLimitRate:percent(t.roundLimits,n),
            anyPartySurvivedRate:percent(t.anyPartySurvived,n),noDeathsRate:percent(t.noDeaths,n),noDropsRate:percent(t.noDrops,n),
            tpkRate:percent(t.tpk,n),deathsModeled:this.options.useDeathSaves,averageRounds:avg(this.roundCount,n),
            medianRounds:(nth(Math.floor((n-1)/2))+nth(Math.floor(n/2)))/2,minRounds,maxRounds,
            mostCommonEndRound:hist.sort((a,b)=>b.count-a.count)[0]?.key??0,averagePartySurvivors:avg(this.survivors,n),
            averagePartyDrops:avg(this.dropCount,n),averagePartyDeaths:avg(this.deathCount,n),
            mostFrequentDeath:top(this.deaths,1)[0]??empty,mostFrequentDrop:top(this.drops,1)[0]??empty,
            partyStats:fighters(this.party),enemyStats:fighters(this.enemy),
            ...(this.summoned && {summonStats:summonStats(this.summoned)}),
            resourceStats:{averagePartyResources:avg(this.partyUsed,n),averagePartyWinResources:avg(this.winsUsed,t.partyWins),
                averageEnemyResources:avg(this.enemyUsed,n),mostUsedActions:top(this.actions),mostUsedResources:top(this.resources)},
            roundStats:this.rounds.map((r,i)=>({round:i+1,averagePartyDamage:r.partyDamage/r.n,averageEnemyDamage:r.enemyDamage/r.n,
                averagePartyAlive:r.aliveParty/r.n,averageEnemiesAlive:r.aliveEnemies/r.n,firstDropRate:percent(r.firstPartyDrop,n)})),
            warnings:top(warnings,12,"text"),danger})
    }
}
