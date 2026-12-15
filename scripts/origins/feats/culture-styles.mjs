import {effect as e, skills, choose} from "./helpers.mjs"

const training=[
    "quarterstaff lightcrossbow estok rapier heavycrossbow",
    "handaxe sling warhammer boevaya-kosa longbow",
    "lighthammer dart maul warpick heavycrossbow",
    "greatclub shortbow sablya spear kompozitnyy-luk",
    "dagger sling shamshir whip luk-vsadnika",
    "mace lightcrossbow shortsword warhammer handcrossbow",
    "dagger sling scimitar sablya blowgun",
    "greatclub dart longsword lance kompozitnyy-luk",
    "spear shortbow longsword greatsword heavycrossbow",
    "sickle dart katana kinzhal-na-tsepi mnogozaryadnyy-arbalet",
    "club shortbow shamshir flail heavycrossbow",
    "spear shortbow estok longbow kompozitnyy-luk",
    "sickle lightcrossbow glaive morningstar luk-vsadnika",
    "kostyanoy-topor sling scimitar whip longbow",
    "shortsword spear dlinnaya-bulava tsepnoy-serp longbow"
]
export const otherRules={
    2753:e("dueling",{bonus:2}),2755:e("shield-cover",{range:5}),2757:e("armor-speed-bonus",{armor:["light"],bonus:5}),
    2759:e("armor-defense",{armor:["medium","heavy"],bonus:1}),2761:e("great-weapon-floor",{min:3}),
    2763:e("two-weapon-fighting"),2765:e("archery",{bonus:"half-pb"}),2767:{senses:{blindsight:10}},
    2769:e("interception"),2771:e("thrown-style",{bonus:2}),2773:e("border-step",{distance:5,reach:5}),
    ...Object.fromEntries(training.map((v,n)=>[2778+3*n,{weapons:v.split(" ")}])),
    2823:skills("per"),2826:{toolChoice:1},2829:{climate:"cold"},2832:skills("sur"),2835:skills("ins"),
    2837:e("stone-history",{expert:true}),2840:choose(),2844:skills("prc"),2847:{languageChoice:1},2850:e("sea-talk"),
    2853:skills("itm"),2856:{tools:["tinker"]},2862:skills("inv"),2865:skills("nat"),2868:skills("ins"),
    2871:skills("prf"),2874:skills("dec"),2877:skills("rel"),2880:skills("ste"),2883:skills("arc"),
    2886:skills("slt"),2889:skills("med"),2892:skills("ath"),2895:skills("acr"),2898:e("stabilize-heal",{amount:1}),
    2901:{note:"Применимо к сюжетным событиям"},2904:{training:2},2907:{training:3},2910:{training:4}
}
