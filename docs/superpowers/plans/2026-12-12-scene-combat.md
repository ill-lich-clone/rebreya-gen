# Scene combat for Rebreya Gen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for the shared integration. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Мастер многократно разыгрывает локальный бой со всей геометрией сцены и полноценными персонажами SRD 2014 без изменения мира.

**Architecture:** Адаптер Foundry подготавливает нейтральные документы, неизменный снимок и варианты сборок. На каждый бой создаются собственное состояние сцены, бойцов, эффектов и ресурсов. Один и тот же синхронный движок работает в браузерных воркерах и запасном режиме. На главном потоке остаются импорт, окно и агрегаты.

**Tech Stack:** ES modules, ApplicationV2, Foundry 14.369, dnd5e 6.0.6, Web Workers, node:test, Node 24.

**Spec:** docs/superpowers/specs/2026-12-12-scene-combat-design.md

## Global Constraints

- Ветка lich_branch, рабочая локальная поставка. Входные правки не включать в коммиты. Сравнение с отдельной исходной копией до изменений. Никаких операций с миром из тестов, без UI и публикации. Поднять версию до 1.7.0.
- Все действия из утверждённого документа. База 2014, авторские правила БЕТА, старые схемы и настройки. Сохранять все количества и стоимость. Закрытые тайные и запертые двери неподвижны. Без произвольного решения мастера в серии.
- Красный тест до правок, затем зелёный. В командах ниже T означает node --v8-pool-size=1 --test --test-concurrency=1 внутри проверенного Job Object 24%. Один процесс проверки одновременно, без параллельных воркеров проверки. На этом ПК модель нескольких ответов имитируется. Рабочая функция поддерживает несколько процессоров.
- Три независимые области с разными причинами ошибок, собственными каталогами и тестами — геометрия, сборки героев и способности. Для их независимой проверки и исправления применяется dispatching-parallel-agents. Общими файлами движка, интерфейса и адаптера управляет один интегратор. Последовательные проверки под единой блокировкой.

## Review Focus

- Реакция, прервавшая движение или телепортацию, исключает все незаконные последующие действия.
- Сквозь закрытую дверь нельзя узнать точную позицию противника. Два одинаковых актора с разных токенов не сливаются.
- Общий ресурс и заклинания не размножаются при создании нового прогона, смене уровня или повторном импорте.
- Воркер вернул устаревший либо повторный результат после отмены и старта другой серии.
- Источник SRD с двумя одинаковыми идентификаторами или без Activity получает конкретный результат проверки, а неподдерживаемый эффект не считается реализованным.

---

### Task 1: Контракты и независимые проверки

**Files:** scripts/scene/scene.mjs, scripts/heroes/hero-factory.mjs, scripts/srd/effects.mjs и их локальные зависимости. Tests: tests/scene-geometry.test.mjs, tests/hero-factory.test.mjs, tests/srd-effects.test.mjs.

**Interfaces:**
- Consumes: Scene, CompendiumCollection, Actor, Item, neutral combatants from the existing adapter.
- Produces: captureScene(scene) → snapshot, createSceneRuntime(snapshot) → runtime. Координаты в единицах сетки, токен привязан левым верхним углом, размеры width/height в клетках, дальность в футах. runtime.distance(a,b), runtime.canSee(a,b), runtime.lineOfEffect(a,b), runtime.cover(a,b) → 0/2/5/Infinity, runtime.canHear(a,b,feet), runtime.path(a,b,rangeFeet,occupants) → массив шагов {x,y,cost,doorId?}, runtime.door(id,open,actor,occupants), runtime.illumination(position), runtime.setTokens(tokens), runtime.doors. Снимок не содержит Documents.
- Produces: loadHeroCatalog() → Promise<catalog>, buildHero(catalog,{ classId, level, ...choices }) → Promise<temporary Actor>, saveHero(actor) → Promise<Actor>, heroChoices(catalog,options) → список допустимых выборов для окна. Быстрая готовая сборка без диалогов.
- Produces: describeSrdItem(item) → descriptor, applySrdFeatures(combatant,actor) добавляет данные и действия к модели, resolveSrdAction({sim,state,actor,action,roller,roundStats}) → true если действие исполнено полностью. Жизненный цикл через дополнительные функции уровня effects.mjs, без зависимости от UI.

- [ ] Добавить отдельные тесты для закрывающейся двери и лучей света, коллизий и разных сеток, 240 сборок, каждого источника паков и реальных последствий активных и пассивных умений.
- [ ] Run: T tests/scene-geometry.test.mjs, T tests/hero-factory.test.mjs, T tests/srd-effects.test.mjs по отдельности. Expected: FAIL до реализации каждого контракта.
- [ ] Реализовать индексированную геометрию, освещение, двери, уровни и измерение дальностей. Выделить построение настоящих документов 2014 и выборы развития. Реализовать обработчики, классификацию и проверяемую таблицу покрытия источников включая небоевые и исключённые. Оставить документированные входы для интеграции.
- [ ] Run: повтор соответствующей команды. Expected: PASS, отдельный список пробелов при неполном моделировании.

### Task 2: Ядро, формулы и ресурсы

**Files:** scripts/combat-simulator.mjs, scripts/foundry-actor-adapter.mjs, scripts/combat/formula.mjs, scripts/combat/resources.mjs, tests/combat-regressions.test.mjs, tests/combat-simulator-conditions.test.mjs.

**Interfaces:**
- Consumes: CombatActionModel, CombatantModel, EncounterSimulator.runOnce(index), neutral activity consumption.
- Produces: прежние публичные методы. Общий словарь запасов на бойца, полная цена действия. formulaValue(formula, options), checkedFormula(formula).

- [ ] Воспроизвести удар после падения в дуэли quality-audit, две потери сознания с лечением, ошибку крита и реакции, лишнее движение, 100 поражений, непонятные формулы и разделяемые заряды. Исправить ожидание теста, который давал крит на единице, сохранив отдельную проверку критического попадания.
- [ ] Run: T tests/combat-regressions.test.mjs. Expected: FAIL, урон после падения и некорректный счётчик.
- [ ] Применять проверки состояния на границах эффектов. Сделать общий расход движения, отделить исторические флаги, обеспечить порядок попадания, крита и реакции. Связать ресурс и количество по источнику. Устранить частичный разбор и нулевые подстановки. Привести шкалу риска и доли исходов в соответствие. Сохранить Extra Attack, БЕТА и лимиты.
- [ ] Run: T tests/combat-*.test.mjs tests/foundry-actor-adapter-*.test.mjs. Expected: PASS, ноль запрещённых побед на выборке 100.

### Task 3: Вовлечение и тактика внутри снимка

**Files:** scripts/combat/scene-combat.mjs, scripts/combat-simulator.mjs, scripts/foundry-actor-adapter.mjs, tests/scene-combat.test.mjs.

**Interfaces:**
- Consumes: createSceneRuntime, snapshot, token IDs, applySrdFeatures, resolveSrdAction.
- Produces: sceneEncounter(scene) → {scene, combatants, warnings}, state.world, события двери, движения, видимости и подкреплений, прежние статистические строки.

- [ ] Добавить сценарии отсутствия контакта, удалённого врага, сигнала до гибели, невидимого героя, укрытия, появления света после открытия, закрытия после прохода, разных уровней и одинаковых токенов. Сравнить снимок до и после.
- [ ] Run: T tests/scene-combat.test.mjs. Expected: FAIL до импорта сцены.
- [ ] Встроить приватное состояние, активацию, слух, поиск пути и взаимодействия. Отфильтровать цели до выбора и при исполнении, включая защитные и зональные эффекты. Проверять реакцию до следующего шага. Связать обработчики SRD с фазами боя. Отделить статистику подкреплений.
- [ ] Run: T tests/scene-*.test.mjs tests/combat-*.test.mjs tests/quick-encounter-*.test.mjs. Expected: PASS.

### Task 4: Расчёт на ядрах и статистика

**Files:** scripts/combat/series.mjs, scripts/combat/worker.mjs, scripts/combat-simulator.mjs, tests/combat-series.test.mjs.

**Interfaces:**
- Consumes: neutral serialized simulation input. runOnce(globalIndex), aggregateResults(rows, requested).
- Produces: SeriesController({simulator, iterations, workerCount, onProgress, onComplete}), start(), cancel(), replay(indexOrKind) и прогресс с прежней сводкой.

- [ ] Проверить одинаковую последовательность, дубли, обрыв после неполного пакета, перестановку, отмену, один настоящий воркер, ограниченную память и равенство статистики.
- [ ] Run: T tests/combat-series.test.mjs. Expected: FAIL до реализации.
- [ ] Пул модульных Worker, динамическая раздача диапазонов, определённое начальное значение, обработка отказов, сокращённые агрегаты, журнал по повтору, кооперативный локальный расчёт с отменой.
- [ ] Run: T tests/combat-series.test.mjs. Expected: PASS при тех же исходах и суммах.

### Task 5: Управление, повтор и проверка поставки

**Files:** scripts/encounter-simulator-app.mjs, scripts/combat/controls.mjs, styles/rebreya-gen.css, module.json, docs/combat-simulator-behavior.md, tests/encounter-simulator-ui.test.mjs, tests/scene-controls.test.mjs.

**Interfaces:**
- Consumes: sceneEncounter, heroChoices, loadHeroCatalog, buildHero, saveHero, SeriesController.
- Produces: те же публичные API, новое управление сценой и героем, повтор по ID, статусы, предсказуемая отмена.

- [ ] Проверить права, независимость документа, двойной щелчок, выбор уровня, обновление без дублей, старую JSON-форму и закрытие окна при расчёте.
- [ ] Run: T tests/scene-controls.test.mjs. Expected: FAIL на отсутствии команд.
- [ ] Подключить элементы управления, предупреждения, выбор вариантов героя, стороны, расстановку, прогресс, отображение света и дверей, выбор боя по номеру. Обновить документацию и версию.
- [ ] Run: T tests/*.test.mjs, синтаксис и ссылки, git diff --check. Expected: PASS. Серийно измерить 4 на 4 и сцену со стенами. Передать изолированный diff на независимое ревью, исправления закрепить регрессиями. Сохранить отдельный отчёт с ограничениями и локальными изменениями.
