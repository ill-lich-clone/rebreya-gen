// Bind indirect mechanics to a specific owner, embedded item and identifier.
// A name or a matching trait on an unrelated actor is not sufficient.
const indirect=new Map([
    ["QGcQYZbVl4bWzi4E.Xa0lRW8VhYHTAQT0",["shadow-stealth","shadowStealth"]],
    ["13K3XK2A3wwxVKLD.93TfWPoMzBoaneMx",["cunning-action","cunningAction"]],
    ["3o2rQBqpzjIHmrBW.QPblx5JLbidICNT5",["parry","parry"]],
    ["D5UqYD1EnTrJaMTO.FbpxIEzUNTLk7pYO",["parry","parry"]],
    ["GlaCGcgIP6YjBjGc.gJ5Nl48TvnTHZarp",["parry","parry"]],
    ["HB49mCOVBXwWeKWQ.Go8ESMzuWcYaFcqE",["aggressive","aggressive"]],
    ["TjWQOgI3A4UAl7lC.SxVatHq02vURYDt3",["nimble-escape","nimbleEscape"]],
    ["egsSDYbqoLCelb0J.lS2o3QOZ2lxKyi0L",["parry","parry"]],
    ["fsPruAIDOg4tVrgb.8MsAKETlPQapB6zn",["parry","parry"]],
    ["iHj5Tkm6HRgXuaWP.flSMgvK8J2USFtGo",["clenched-fist","arcane-hand"]],
    ["iHj5Tkm6HRgXuaWP.kKg1WU7qO2fLSB0e",["forceful-hand","arcane-hand"]],
    ["iHj5Tkm6HRgXuaWP.rne03sCadusyP3Yg",["grasping-hand","arcane-hand"]],
    ["iHj5Tkm6HRgXuaWP.vgK74YR1Lv2WrGCx",["interposing-hand","arcane-hand"]],
    ["rb7OJt822wIO52qY.VAwElWvqJg63fWL2",["parry","parry"]]
])
export function route(owner,id,key) {
    const entry=indirect.get(owner+"."+id)
    if (entry && entry[0]===key) return entry[1]
}

const active=new Set(["action","bonus","reaction","legendary"])

export function actionsBySource(npc) {
    // A special damage roll or healing rider cannot be chosen in place of
    // the parent action. Group real turn slots once per projected creature.
    const byId=new Map()
    for (const a of npc.actions) {
        if (a.executable!==true || a.disabled || !a.sourceId || a.id==="fallback-basic-attack" || !active.has(a.actionSlot)) continue
        const list=byId.get(a.sourceId)
        if (list) list.push(a)
        else byId.set(a.sourceId,[a])
    }
    return byId
}

// Shared by the installed-pack audit and the import preview. A passive trait
// can have activities for displaying rolls without granting a turn action.
export function monsterActionCard(owner,item,activities,byId,monster) {
    if (!activities.some(a=>active.has(a?.activation?.type))) return
    const id=item.id ?? item._id
    const key=item.system?.identifier || item.name
    const choices=byId.get(id)
    const mapped=!!choices && activities.some(a=>a && !a.disabled && choices.some(c=>c.actionSlot===a.activation?.type))
    const card={id,key,type:"action",mapped}
    if (key==="breath-weapons" && mapped) {
        const variants=choices.filter(a=>a.srd?.dragonAction)
        const main=variants.find(a=>a.type==="save")
        card.mapped=!!main?.rechargeKey && variants.some(a=>a.srd?.dragonBreath && a.id!==main.id &&
            a.rechargeKey===main.rechargeKey && a.recharge===main.recharge)
    }
    if (!card.mapped) {
        const via=route(owner,id,key)
        if (via && (via==="arcane-hand" || monster?.[via])) card.via=via
    }
    return card
}
