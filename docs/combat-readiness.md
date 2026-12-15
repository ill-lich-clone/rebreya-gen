# Готовность симулятора — НЕ ГОТОВО

Foundry 14.369 · Gen 1.7.85 · Main 1.6.54 · dnd5e 6.0.6 · файлы на диске

Проверка 2026-12-15T04:52:59+00:00 · отпечаток `0e37d73898e2e4d1d81defb95fbccd65f5897b160c5f7bc22c3ab5b7cc561a9d`

Обновление через `npm run verify:combat`. [Критерии](superpowers/specs/2026-12-12-combat-readiness.md) · [Очередь по UUID и результаты боёв](combat-readiness.json) · [Описание правил](srd-2014-coverage.md)

## Остаток автоматизации

По трём спискам учтено **1727/1955 (88,3%)**. Осталось на разбор **228**. В эту долю входят боевые правила с полной реализацией по каталогу, предметы хотя бы с одним проверенным свойством и активные карточки монстров с маршрутом исполнения. Готовность к игре дополнительно зависит от поведения ИИ, полноты эффектов и проверки в мире.

- Правил с ограничениями или без реализации — **34 из 396**. Заклинания — 33, умения — 1.
- В готовых сборках требуют проверки 17 разных правил. С повторами по классам и уровням — 194 из 4253.
- Магических предметов без подтверждённого эффекта — **150 из 599**. Пропущено записей в описи — 0, повторов — 0. Одно проверенное свойство не гарантирует работу всей карточки.
- Активные карточки без заклинаний у 337 существ — **916/960 (95,4%)**. Напрямую распознаны 902, через другие механики — 14. На разборе 44 карточек у 39 существ, разных идентификаторов — 20.

В конце отчёта перечислены идентификаторы. Одна механика может относиться сразу к нескольким записям. Пассивные свойства монстров в долю не входят. Призванные существа учтены в бестиарии один раз.

## Реализация боевых правил по каталогу

- Всего без отметок о неполной реализации — **362/396 (91,4%)**.
- Заклинания — 201/234 (85,9%). Умения — 161/162 (99,4%).
- За рамками этого расчёта остаются выборы при развитии (47), внебоевые эффекты (106) и согласованные исключения (4).

Доля в каталоге не измеряет точность правил за игровым столом. Для готовности требуются все проверки ниже.

## Что мешает готовности

- Локальные ограничения в сборках — 147
- Заклинания с неполными или неизвестными правилами — 33
- Умения с неполными или неизвестными правилами — 1
- Требуют разбора Cast — 25
- Нет актуального подтверждения — эффекты правил и тактика
- Нет актуального подтверждения — свойства и расход предметов
- Нет актуального подтверждения — игровой мир Foundry 14 с Main
- Нет актуального подтверждения — скорость, отзывчивость и параллельный расчёт

## Расы, черты и магические предметы SRD 2014

- Расы в стартовых сборках — 9/9 (100%). Проверены выдача, размер, скорость и тёмное зрение. Каждый шаблон по умолчанию сохраняет свою расу.
- Выбор расы для каждого класса — 216/216 (100%). Отдельно проверены сборки на 1-м и 20-м уровнях. Проверяется создание и импорт, без боевого прогона каждой замены.
- Опознаны расовые свойства — 26/26 (100%). Проверено срабатывание в бою или рост хитов — 22/22 (100%). Вне боя остаются 4.
- Опциональные черты в этом паке входят в число умений выше. Реализация без пометок — 1/1 (100%). Есть подтверждённое срабатывание — 1/1 (100%).
- Отдельные испытания свойств предметов без Cast — 415/415 (100%). Проверяются условия ношения, расход, действующие бонусы и сохранность исходной карточки.
- Магические предметы с хотя бы одним проверенным свойством или заклинанием — 449/599 (75%). Разные варианты предмета считаются по UUID, несколько действий одной вещи учитываются один раз.

Эти показатели отражают проверенные сценарии, а не все возможные эффекты. Складывать доли разных групп нельзя. КД доспехов, пассивные бонусы и сопротивления проверяются на исходных карточках и модели рассчитанных данных Actor. Проверка в игровом мире учитывается отдельно.

## Призывы SRD 2014

- Сравнение боевых данных копий с исходными NPC — 117/117 (100%). Ход под управлением ИИ с проверкой приказа, расхода и удаления — 117/117 (100%).
- Из исходных карточек действий без заклинаний распознано 192/197 (97,5%). Боевые заклинания существ — 34/34 (100%). Отдельно учтено внебоевых заклинаний — 10.
- В контрольном ходе нанесли урон 110, наложили эффект без урона 4. Уклонение существ без боевых действий — 3/3 (100%).
Проверка ставит по одной копии рядом с противником в подходящей среде. Успешный ход подтверждает выбранное действие. Остальные действия этого существа требуют собственных проверок.
Карточки без исполнения — couatl/change-shape, green-hag/illusory-appearance, nightmare/ethereal-stride, sea-hag/illusory-appearance, sprite/heart-sight.

## Бестиарий SRD 2014

- Активные карточки без заклинаний у 337 существ — **916/960 (95,4%)**. Напрямую распознаны 902, через другие механики — 14. На разборе 44 карточек у 39 существ, разных идентификаторов — 20.
- Распознаны карточки боевых заклинаний NPC — 248/248 (100%). Отдельно вне боя — 61, исключены — 4. Эти копии заклинаний не прибавляются к общему числу правил.
- Одна карточка учитывается один раз у каждого владельца. Достаточно одного исполнимого действия. Полнота многочастных атак и выбор тактики требуют отдельных проверок.

## Автоматические проверки

- Тесты — 3362/3362, пропущено 0, отменено 0, отложено 0.
- Сборки — 240/240 (100%). На каждом уровне один бой с повтором. Используется модель Actor на копиях паков.
- С монстрами SRD 2014 — 48/48 (100%) дуэлей на уровнях 1, 5, 11 и 20, 3/3 (100%) боёв 4 на 4 в тёмном зале с освещением и закрытой дверью.
- В выборке 26 разных записей NPC. В 47 боях противник совершил действие. Проверяются повторы, расходы и неизменность источника. Это отдельная проверка на исходных данных паков без подготовки производных полей игровым клиентом.
- Сверены расходы у 240/240 героев. ИИ применил 1055 действий и реакций с регистрацией оплаты.
- Запуск боевых заклинаний — 234/234 (100%). Для каждого проверены источник, срабатывание, изменение боя и расход ячейки.
- Испытания умений — 162/162 (100%). Для каждого документа нужен проверяемый результат на герое соответствующего класса.
- Применение распознанных Cast — 107/107 (100%). Проверены эффект, ячейки и списание базовой цены. Усиленное применение — 3/3. Все действия испытываются на копиях, включая условные и случайные результаты.
- Распознаны Cast — 107/132 (81,1%). Хотя бы одно распознано у 38/48 предметов.
- Из них прямой выбор — 85, после победы над элементалем — 13, случайные исходы d100 — 9.
- Рассмотрены отдельно — 0. Вне боя — 0, по решению мастера — 0.
- На проверке — нет UUID в каталоге (0), решение мастера (3), вне боя (22), только свободные предметы (0), нужно место на другом плане (0), случайный результат (0), нет обработчика (0)
- Отдельно распознаны лечебные расходники — 4.

## Выбор ИИ в первом контрольном ходу

- Заклинания — 177/230 (77%).
- Умения — 6/44 (13,6%).
- Применение предметов — 47/107 (43,9%).
- Заклинания в сборке доступного класса с первого подходящего уровня — 43/230 (18,7%).
- Умения при подготовленных условиях с полным набором действий — 14/44 (31,8%).
- Предметы со штатными заклинаниями и способностями носителя — 2/107 (1,9%).

Считаются только действия и бонусные действия с отдельным испытанием выбора. У ИИ сохраняются альтернативы. Для защитного умения или узкоспециализированного заклинания подходящего повода может не быть. Эта частота выбора не является оценкой полноты правил.

Для запуска отдельно взятого заклинания используется тестовый заклинатель 20-го уровня с подготовленными целями и местностью. Умения проверяются на сборках 20-го уровня, а первый порог критического попадания воина — на 14-м, до его замены. Эти сценарии не охватывают все исходы, тактику ИИ и развитие по уровням. На тестовой копии ожерелья задано по одной бусине каждого типа. У палочки чудес ИИ выбирает только цель. Результат определяет таблица d100.

| Класс | Проверено | Победы героя | Победы стража | Проблемные уровни |
|---|---:|---:|---:|---|
| barbarian | 20/20 | 20 | 0 | — |
| bard | 20/20 | 19 | 1 | — |
| cleric | 20/20 | 18 | 2 | — |
| druid | 20/20 | 19 | 1 | — |
| fighter | 20/20 | 20 | 0 | — |
| monk | 20/20 | 20 | 0 | — |
| paladin | 20/20 | 20 | 0 | — |
| ranger | 20/20 | 19 | 1 | — |
| rogue | 20/20 | 18 | 2 | — |
| sorcerer | 20/20 | 18 | 2 | — |
| warlock | 20/20 | 19 | 1 | — |
| wizard | 20/20 | 18 | 2 | — |

## Что доступно готовым персонажам

В 240 сборках с перечнем источников доля боевых правил без известных ограничений составляет 4059/4253 (95,4%). До импорта в симулятор из Actor берутся умения и доступные заклинания. Повтор одного UUID учитывается один раз на сборку. Расхождение при импорте блокирует подтверждение сборки. Частота действий в бою и полнота всего каталога считаются отдельно.

| Правило с ограничениями | Сборок | Классы |
|---|---:|---|
| mage-hand | 40 | bard, wizard |
| thaumaturgy | 40 | cleric, sorcerer |
| druidcraft | 20 | druid |
| prestidigitation | 20 | ranger |
| fast-hands | 18 | rogue |
| earthquake | 12 | cleric, druid |
| remove-curse | 9 | paladin |
| etherealness | 7 | cleric |
| antimagic-field | 6 | cleric |
| control-water | 4 | cleric, druid |
| gate | 4 | cleric |
| shapechange | 4 | druid |
| storm-of-vengeance | 4 | druid |
| word-of-recall | 3 | cleric |
| calm-emotions | 1 | cleric |
| meld-into-stone | 1 | cleric |
| stone-shape | 1 | cleric |

## Применение заклинаний из предметов

Без подтверждённого разбора осталось 25 применений.
- Wand of Magic Detection — 1 из 1. detect-magic (вне боя)
- Crystal Ball of Telepathy — 2 из 2. scrying (вне боя), suggestion (решение мастера)
- Crystal Ball of True Seeing — 1 из 1. scrying (вне боя)
- Staff of the Woodlands — 3 из 8. awaken (вне боя), locate-animals-or-plants (вне боя), speak-with-animals (вне боя)
- Rod of Alertness — 2 из 4. detect-magic (вне боя), detect-poison-and-disease (вне боя)
- Hat of Disguise — 1 из 1. disguise-self (вне боя)
- Helm of Telepathy — 2 из 2. detect-thoughts (вне боя), suggestion (решение мастера)
- Ring of Animal Influence — 1 из 3. speak-with-animals (вне боя)
- Ring of Three Wishes — 1 из 1. wish (решение мастера)
- Staff of Charming — 1 из 3. comprehend-languages (вне боя)
- Crystal Ball — 1 из 1. scrying (вне боя)
- Staff of the Magi — 3 из 19. knock (вне боя), arcane-lock (вне боя), detect-magic (вне боя)
- Helm of Comprehending Languages — 1 из 1. comprehend-languages (вне боя)
- Medallion of Thoughts — 1 из 1. detect-thoughts (вне боя)
- Crystal Ball of Mind Reading — 2 из 2. scrying (вне боя), detect-thoughts (вне боя)
- Necklace of Prayer Beads — 2 из 7. planar-ally (вне боя), wind-walk (вне боя)

## Боевые правила с ограничениями или без реализации

### Заклинания — 33

- `antilife-shell`, `antimagic-field`, `calm-emotions`, `control-water`, `create-or-destroy-water`, `delayed-blast-fireball`
- `demiplane`, `druidcraft`, `earthquake`, `etherealness`, `freezing-sphere`, `gaseous-form`
- `gate`, `globe-of-invulnerability`, `greater-restoration`, `mage-hand`, `magic-jar`, `meld-into-stone`
- `passwall`, `prestidigitation`, `remove-curse`, `rope-trick`, `shapechange`, `speak-with-plants`
- `stone-shape`, `storm-of-vengeance`, `telekinesis`, `teleport`, `thaumaturgy`, `transport-via-plants`
- `true-polymorph`, `unseen-servant`, `word-of-recall`

### Умения и черты — 1

- `fast-hands`

## Магические предметы без подтверждённого эффекта

Типы соответствуют документам в паке Foundry. Здесь есть и внебоевые предметы.

### Расходуемые предметы — 83

- `alchemy-jug`, `apparatus-of-the-crab`, `arrow-of-slaying`, `bag-of-beans`, `bead-of-force`, `bolt-of-slaying`
- `broom-of-flying`, `candle-of-invocation`, `carpet-of-flying-3x5`, `carpet-of-flying-4x6`, `carpet-of-flying-5x7`, `carpet-of-flying-6x9`
- `chime-of-opening`, `crystal-ball`, `crystal-ball-of-mind-reading`, `crystal-ball-of-telepathy`, `crystal-ball-of-true-seeing`, `cube-of-force`
- `cubic-gate`, `decanter-of-endless-water`, `deck-of-illusions`, `deck-of-many-things`, `dimensional-shackles`, `dust-of-dryness`
- `dust-of-sneezing-and-choking`, `efreeti-bottle`, `eversmoking-bottle`, `feather-token-anchor`, `feather-token-bird`, `feather-token-fan`
- `feather-token-swan-boat`, `feather-token-tree`, `feather-token-whip`, `folding-boat`, `gem-of-brightness`, `horn-of-blasting`
- `horseshoes-of-a-zephyr`, `horseshoes-of-speed`, `instant-fortress`, `iron-bands-of-binding`, `iron-flask`, `manual-of-bodily-health`
- `manual-of-gainful-exercise`, `manual-of-golems`, `manual-of-quickness-of-action`, `marvelous-pigments`, `mirror-of-life-trapping`, `oil-of-etherealness`
- `oil-of-sharpness`, `philter-of-love`, `pipes-of-haunting`, `pipes-of-the-sewers`, `portable-hole`, `potion-of-animal-friendship`
- `potion-of-clairvoyance`, `potion-of-gaseous-form`, `potion-of-mind-reading`, `potion-of-poison`, `restorative-ointment`, `rope-of-climbing`
- `rope-of-entanglement`, `scarab-of-protection`, `sling-bullet-of-slaying`, `sovereign-glue`, `spell-scroll-1st-level`, `spell-scroll-2nd-level`
- `spell-scroll-3rd-level`, `spell-scroll-4th-level`, `spell-scroll-5th-level`, `spell-scroll-6th-level`, `spell-scroll-7th-level`, `spell-scroll-8th-level`
- `spell-scroll-9th-level`, `spell-scroll-cantrip`, `sphere-of-annihilation`, `talisman-of-pure-good`, `talisman-of-ultimate-evil`, `tome-of-clear-thought`
- `tome-of-leadership-and-influence`, `tome-of-understanding`, `universal-solvent`, `well-of-many-worlds`, `wind-fan`

### Снаряжение — 41

- `amulet-of-proof-against-detection-and-location`, `animated-shield`, `armor-of-invulnerability`, `armor-of-vulnerability`, `belt-of-dwarvenkind`, `demon-armor`
- `eyes-of-minute-seeing`, `hat-of-disguise`, `helm-of-comprehending-languages`, `helm-of-telepathy`, `immovable-rod`, `ioun-stone-of-absorption`
- `ioun-stone-of-awareness`, `ioun-stone-of-greater-absorption`, `ioun-stone-of-mastery`, `ioun-stone-of-regeneration`, `ioun-stone-of-reserve`, `ioun-stone-of-sustenance`
- `medallion-of-thoughts`, `orb-of-dragonkind`, `plate-armor-of-etherealness`, `ring-of-mind-shielding`, `ring-of-regeneration`, `ring-of-spell-storing`
- `ring-of-spell-turning`, `ring-of-the-ram`, `ring-of-three-wishes`, `ring-of-x-ray-vision`, `robe-of-eyes`, `robe-of-scintillating-colors`
- `robe-of-the-archmagi`, `robe-of-useful-items`, `rod-of-absorption`, `rod-of-lordly-might`, `rod-of-rulership`, `rod-of-security`
- `shield-of-missile-attraction`, `talisman-of-the-sphere`, `wand-of-enemy-detection`, `wand-of-magic-detection`, `wand-of-secrets`

### Оружие — 21

- `dancing-greatsword`, `dancing-longsword`, `dancing-rapier`, `dancing-scimitar`, `dancing-shortsword`, `defender-greatsword`
- `defender-longsword`, `defender-rapier`, `defender-scimitar`, `defender-shortsword`, `luck-blade-greatsword`, `luck-blade-longsword`
- `luck-blade-rapier`, `luck-blade-scimitar`, `luck-blade-shortsword`, `net-1`, `net-2`, `net-3`
- `staff-of-striking`, `staff-of-thunder-and-lightning`, `sun-blade`

### Контейнеры — 4

- `bag-of-devouring`, `bag-of-holding`, `efficient-quiver`, `handy-haversack`

### Ценности — 1

- `book-of-shadows`

## Активные карточки монстров для разбора

- **Adult Bronze Dragon** (`VCuG0Z3MrO8kfDU0`) — `change-shape`
- **Adult Gold Dragon** (`MO382D2sxtAIuUC5`) — `change-shape`
- **Adult Silver Dragon** (`geM2F7HvVGhtk3h4`) — `change-shape`
- **Ancient Brass Dragon** (`pAuiNDr7nvpsW9nG`) — `change-shape`
- **Ancient Bronze Dragon** (`35Y64PEFFdvQS0ra`) — `change-shape`
- **Ancient Copper Dragon** (`u0FWdplSOMTXGnN1`) — `change-shape`
- **Ancient Gold Dragon** (`ckOF3vQrnjFnZIDU`) — `change-shape`
- **Ancient Silver Dragon** (`gf9QbHdMAfvFtxcv`) — `change-shape`
- **Chain Devil** (`KtM6IV9I5l1MWUDk`) — `animate-chains`, `unnerving-mask`
- **Cloaker** (`HPUO3weiwRQnql0d`) — `phantasms`
- **Couatl** (`ZaP1H91t4FzbRqR5`) — `change-shape`
- **Deva** (`m4H3hjamBNMH09S9`) — `change-shape`
- **Doppelganger** (`mWbrPhcKOz6oLXMV`) — `read-thoughts`, `shapechanger`
- **Ghost** (`qoFEjfrANBdrCP6m`) — `etherealness`
- **Gorgon** (`nZthq6WHLhcdu3te`) — `petrifying-breath`
- **Green Hag** (`saq6WM959pKHuaqP`) — `illusory-appearance`
- **Imp** (`dLQiESMsfsXijD5c`) — `shapechanger`
- **Lamia** (`MnoL59nOOfYatAkQ`) — `intoxicating-touch`
- **Mimic** (`hx240PG5r5qpRet3`) — `shapechanger`
- **Mummy Lord** (`UFW8M3JHzHkxUEGM`) — `whirlwind-of-sand`
- **Night Hag** (`xvh2UOKv1bh03Gih`) — `change-shape`, `etherealness`, `nightmare-haunting`
- **Nightmare** (`5SgVGhQBswgWRwsF`) — `ethereal-stride`
- **Oni** (`L1w8yBkInMscfJ3F`) — `change-shape`
- **Phase Spider** (`llSG0Hi4eGlRlQ4o`) — `ethereal-jaunt`
- **Quasit** (`bwtkdzavdNHISgp4`) — `shapechanger`
- **Rust Monster** (`WJsxqbHU28D64lWT`) — `antennae`
- **Sea Hag** (`OQqybZoMeDFn5AFD`) — `illusory-appearance`
- **Shield Guardian** (`z85EsGS2GVWj46qE`) — `spell-storing`
- **Shrieker** (`TaK6nQMGqZ0y8gt7`) — `shriek`
- **Solar** (`lOYt73eaJojBDxAV`) — `flying-sword`
- **Sprite** (`MUpBNDoJEr09bLaO`) — `heart-sight`
- **Succubus/Incubus** (`VmdyZDjqAc8vdncY`) — `etherealness`, `shapechanger`
- **Treant** (`NB6wUgVqeOQtsQKu`) — `animate-trees`
- **Vampire** (`DDO9lDCDtNHkfShP`) — `shapechanger`
- **Werebear** (`oRBnO5OHoOZzlCOr`) — `shapechanger`
- **Wereboar** (`J9hgSaZODGjrNl9B`) — `shapechanger`
- **Wererat** (`CrnUJhTbkdZjCZsH`) — `shapechanger`
- **Weretiger** (`zIr3NaNF0mWz5Ahq`) — `shapechanger`
- **Werewolf** (`7tRhrxuknTpHpYcA`) — `shapechanger`
