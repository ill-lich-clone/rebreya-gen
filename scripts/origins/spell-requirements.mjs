// Only creature-producing spells qualify. Conjure Barrage and Instant
// Summons do not create combatants despite their names.
const summons=new Set(["find-familiar","find-steed","animate-dead","create-undead","phantom-steed",
    "conjure-animals","conjure-elemental","conjure-minor-elementals","conjure-woodland-beings",
    "conjure-celestial","conjure-fey"])
export const summonsCreature=id=>summons.has(id)

export function needsSpell(r,s){
    return r && (r.summon && !s.summon || r.spell && !s.spells?.includes(r.spell) ||
        r.school && !s.schools?.includes(r.school))
}

// Feats may change the size of the book and the preparation limit. Resolve
// only their outstanding spell requirements after the ordinary class picker
// has chosen legal spells. No second set of spell choices or starter guesses.
export function spellChecks(){
    const checks=[]
    return {
        defer(key,at,pool,candidates){
            for(const f of candidates)checks.push({key,at,pool,id:f.id,rule:f.requires})
        },
        learn(spell,at){
            const {identifier,school}=spell.system
            for(const check of checks){
                const r=check.rule
                if(check.met || at>check.at)continue
                if(r.summon && !summonsCreature(identifier) || r.school && r.school!==school ||
                    r.spell && r.spell!==identifier)continue
                check.met=true
            }
        },
        prune(selected){
            for(const check of checks){
                if(check.met)continue
                const {key,id,pool}=check
                if(selected[key]===id)return key
                const index=pool.findIndex(o=>o.id===id)
                if(index>=0)pool.splice(index,1)
            }
        }
    }
}
