import {minor} from "./feats/minor.mjs"
import {general} from "./feats/general.mjs"
import {major} from "./feats/major.mjs"
import {multiclass} from "./feats/multiclass.mjs"
import {racial} from "./feats/racial.mjs"
import {other} from "./feats/other.mjs"
import {minorRules} from "./feats/minor-rules.mjs"
import {generalRules} from "./feats/general-rules.mjs"
import {majorRules} from "./feats/major-rules.mjs"
import {multiclassRules} from "./feats/multiclass-rules.mjs"
import {racialRules} from "./feats/racial-rules.mjs"
import {otherRules} from "./feats/culture-styles.mjs"

function attach(entries,rules){
    return entries.map(entry=>{
        if(entry.status!=="active")return entry
        const parts=rules[entry.ix]
        if(!parts)return {...entry,note:"Условие применения проверяет мастер"}
        return {...entry,...parts}
    })
}
export const rebreyaFeats=[
    ...attach(minor,minorRules),...attach(general,generalRules),...attach(major,majorRules),
    ...attach(multiclass,multiclassRules),...attach(racial,racialRules),...attach(other,otherRules)
]
export const featById=new Map(rebreyaFeats.map(feat=>[feat.id,feat]))
export const featByHeading=new Map(rebreyaFeats.filter(feat=>feat.ix).map(feat=>[feat.ix,feat]))
