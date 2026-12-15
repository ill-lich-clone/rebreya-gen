// Events arrive in round order. Count an interval once even when several
// targets take damage simultaneously. No log parsing or participant scans.
export function replayPace({events,rounds}) {
    let last=0,gap=0,damagingRounds=0,dodge=0,dash=0,deathSaves=0,turns=0
    let attributed=false,lastPartyDamage=0,lastEnemyDamage=0,partyHitsBlocked=0,enemyHitsBlocked=0
    for (const event of events) {
        switch (event.type) {
            case "damage": {
                const amount=event.countedDamage ?? event.amount
                if (event.attackingTeam==="party") {
                    attributed=true
                    if (amount>0) lastPartyDamage=event.round
                    else if (event.immune) partyHitsBlocked++
                } else if (event.attackingTeam==="enemy") {
                    attributed=true
                    if (amount>0) lastEnemyDamage=event.round
                    else if (event.immune) enemyHitsBlocked++
                }
                if (amount>0 && event.round>last) {
                    gap=Math.max(gap,event.round-last-1)
                    last=event.round
                    damagingRounds++
                }
                break
            }
            case "turn": turns++; break
            case "dodge": dodge++; break
            case "dash": dash++; break
            case "deathSave": deathSaves++; break
        }
    }
    return {damagingRounds,lastHit:last,gap:Math.max(gap,rounds-last),dodge,dash,deathSaves,turns,
        attributed,lastPartyDamage,lastEnemyDamage,partyHitsBlocked,enemyHitsBlocked}
}

function sideLabel(name,opponent,round,blocked) {
    const result=round ? "последний урон по "+opponent+" — раунд "+round : "урона по "+opponent+" нет"
    return " · "+name+" — "+result+(blocked ? " · попаданий без урона из-за иммунитета — "+blocked : "")
}

export function paceLabel(run,index) {
    if (!run.timeout && !(run.rounds>10)) return ""
    const info=replayPace(run)
    const status=run.winnerReason==="bothSidesOut"?"обе стороны выбыли · ":run.timeout?"достигнут лимит · ":""
    const sides=info.attributed
        ? sideLabel("Группа","врагам",info.lastPartyDamage,info.partyHitsBlocked)+
          sideLabel("Враги","группе",info.lastEnemyDamage,info.enemyHitsBlocked) : ""
    return `Бой № ${index+1} · ${status}раундов с уроном — ${info.damagingRounds} из ${run.rounds} · без урона подряд — ${info.gap} · Уклонений — ${info.dodge} · Рывков — ${info.dash} · спасбросков от смерти — ${info.deathSaves}${sides}`
}
