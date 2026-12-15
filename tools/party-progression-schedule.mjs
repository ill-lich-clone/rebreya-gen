import {pathToFileURL} from "node:url"

// Independent of the monster selection pilots. Both level-one scenes use
// every slider setting for the ability pairs. For later levels use 1, 5, 10.
const byLevel=[
    ["cleric/bless","cleric/healing-word","fighter/second-wind","wizard/magic-missile","rogue/sneak-attack"], // 1
    ["fighter/action-surge","ranger/hunters-mark","wizard/shield"], // 2
    ["cleric/spiritual-weapon","ranger/colossus-slayer"], // 3
    ["wizard/scorching-ray","cleric/hold-person"], // 4
    ["wizard/fireball","cleric/mass-healing-word"], // 5
    ["wizard/fireball","cleric/channel-divinity-preserve-life"], // 6
    ["wizard/banishment","cleric/healing-word"], // 7
    ["wizard/lightning-bolt","cleric/divine-strike"], // 8
    ["wizard/cone-of-cold","ranger/hunters-mark"], // 9
    ["wizard/cone-of-cold","cleric/healing-word"], // 10
    ["ranger/volley","wizard/chain-lightning","wizard/counterspell"], // 11
    ["wizard/counterspell","cleric/heal"], // 12
    ["cleric/channel-divinity-turn-undead","cleric/divine-word"], // 13
    ["wizard/greater-invisibility","cleric/channel-divinity-turn-undead"], // 14
    ["ranger/conjure-woodland-beings","wizard/greater-invisibility"], // 15
    ["wizard/finger-of-death","cleric/channel-divinity-preserve-life"], // 16
    ["wizard/meteor-swarm","fighter/action-surge"], // 17
    ["wizard/disintegrate","wizard/meteor-swarm"], // 18
    ["wizard/counterspell","wizard/meteor-swarm"], // 19
    ["wizard/power-word-kill","wizard/counterspell","wizard/meteor-swarm"], // 20
]

export function schedule(){
    const jobs=[]
    for(const [i,keys] of byLevel.entries()){
        const pairs=keys.map(s=>{
            const [id,key]=s.split("/")
            return {id,key}
        })
        for(const preset of i?["level-"+(i+1)]:["open","goblins"]){
            for(const iq of [5,1,10,0,2,3,4,6,7,8,9]){
                const omit=!i || [1,5,10].includes(iq)?pairs:[]
                jobs.push({preset,iq,omit,start:0,count:i?100:500,step:i?10:20})
                if(!i)jobs.push({preset,iq,omit:[],start:500,count:1500,step:50})
            }
        }
    }
    return jobs
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
    console.log(JSON.stringify(schedule()))
