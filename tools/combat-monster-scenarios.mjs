// Small, stable sample of actual NPCs across all 12 default character builds.
// Its denominator never counts towards implementation of spells or features.
const opponents=[
    [1,["Wolf","Guard","Goblin","Kobold","Bandit","Skeleton"]],
    [5,["Scout","Orc","Ghoul","Thug","Bandit Captain","Brown Bear","Ogre","Zombie"]],
    [11,["Veteran","Hill Giant","Troll","Gladiator","Giant Scorpion","Manticore"]],
    [20,["Young Red Dragon","Stone Golem","Assassin","Fire Giant","Young Black Dragon","Wyvern"]]
]
const groups=[
    [3,["Goblin","Wolf","Goblin","Wolf"]],
    [5,["Bandit Captain","Orc","Scout","Ogre"]],
    [11,["Hill Giant","Veteran","Ghoul","Giant Scorpion"]]
]
export function scenarios(classes) {
    return [
        ...opponents.flatMap(([level,foes],n)=>classes.map((id,i)=>({
            id:id+"-"+level,classes:[id],level,enemies:[foes[(i+n)%foes.length]]
        }))),
        ...groups.map(([level,enemies],i)=>({
            id:"group-"+level,classes:classes.slice(i*4,i*4+4),level,enemies
        }))
    ]
}

const same=(a,b)=>Array.isArray(a) && a.length===b.length && b.every((name,i)=>name===a[i])
export function confirmed(rows,cases) {
    const complete=new Set()
    for (const c of cases) {
        const r=rows?.find(r=>r.id===c.id)
        if (!r || !Array.isArray(r.issues) || r.issues.length || !(r.rounds>0) || r.level!==c.level ||
            !same(r.enemies,c.enemies) || !same(r.classes,c.classes) || !["party","enemy"].includes(r.winner) ||
            !Array.isArray(r.actorIds) || r.actorIds.length!==c.enemies.length || !r.actorIds.every(Boolean) ||
            !r.sourceIntact || !r.repeatVerified || !r.costVerified || !(r.heroActions+r.monsterActions>0)) continue
        if (c.classes.length>1 && (!r.doorOpened || !(r.heroActions>0 && r.monsterActions>0))) continue
        complete.add(c.id)
    }
    return complete
}
