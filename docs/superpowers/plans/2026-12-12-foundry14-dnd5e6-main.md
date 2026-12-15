# Rebreya Gen, Foundry 14 и Main Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Вернуть инструменты мастера на dnd5e 6.0.6, сделать отказ закупки восстановимым и исключить лишние обращения к Main.

**Architecture:** Системные данные читает адаптер Gen. Резервом владеет Gen, окончательным исходом покупки — существующий журнал Main. Общение через прежние методы и сокеты.

**Tech Stack:** ES-модули, Foundry 14.369, dnd5e 6.0.6, Node 24, node:test, LevelDB.

**Spec:** docs/superpowers/specs/2026-12-12-foundry14-dnd5e6-main-design.md

## Global Constraints

- Обе локальные папки на lich_branch. Сохранить пользовательские правки и файлы вне Git. Не добавлять их в коммиты. Не менять игровые миры, не публиковать.
- Сохранить поддержку 5.2.x, минимум ядра 13, необязательный Main, все флаги, настройки, цены, формулы, количество, бюджет, роли и совместимость старых снимков.
- Все команды node --test запускать с --test-concurrency=1. Один запуск за раз с проверенным ограничением Job Object 24%. Полная проверка каждого репозитория перед итоговым коммитом. В смешанном Gen не включать пользовательские правки ради коммита.

## Review Focus

- Повтор transactionId после отказа и восстановления источника не применяет эффекты.
- Подменённый отпечаток или пропажа ответа не освобождает запас.
- Карточки урона с тем же источником не создают вторую заявку.
- Ранний ready в Gen и сбой календаря Main не ломают автономные инструменты.
- Инициатива ноль и пустое описание таблицы не теряют корректное значение.

---

### Task 1: Подтверждённый отказ Main

**Files:** ../rebreya-main/scripts/features/trading/purchase-basket-service.js, scripts/infrastructure/foundry/purchase-basket-journal-repository.js, tests/purchase-basket-journal-repository.test.mjs, module.json, scripts/main-1.6.43.js, scripts/main.js, README.md, docs/function-passport.md внутри Main.

**Interfaces:**
- Consumes: PurchaseBasketService.commit(payload, { requestedByUserId }), DurableMutationJournal.recordTerminal(record, result).
- Produces: PurchaseBasketJournalRepository.recordTerminal(record, result) и find(id) с подтверждённой фазой rejected-before-apply, terminal, request, fingerprint, result.status, result.error.code.

- [ ] Добавить тест терминального отказа на реальном репозитории. Для пяти кодов из спецификации проверить `assert.equal(record.phase, "rejected-before-apply")`, повтор с восстановленным источником `assert.equal(prepareCalls, 1)`, конфликт и отсутствие побочных эффектов. Техническая ошибка оставляет пустой журнал. Проверить сохранение успешных записей при череде отказов.
- [ ] Run: из Main `node --test --test-concurrency=1 tests/purchase-basket*.test.mjs`. Expected: FAIL, запись отсутствует.
- [ ] Внутри catch подготовки записывать только разрешённые причины, сохранять исходный код при повторе. Не менять общий журнал и успешный ответ. Ограничить новые записи отдельно от прежних 64. Версия 1.6.43, синхронизировать импорты, описание API и паспорт.
- [ ] Run: та же команда. Expected: PASS. Итоговая проверка Main по AGENTS.md и отдельный локальный commit только этих файлов.

### Task 2: Резервы, повтор и интеграция с Main

**Files:** scripts/purchase/purchase-settlement-store.mjs, purchase-app.mjs, purchase-panel-integration.mjs и purchase-draft-store.mjs рядом с ним, scripts/rebreya-gen.mjs, tests/purchase-*.test.mjs.

**Interfaces:**
- Consumes: find(id) из задачи 1, purchasePayloadFingerprint(payload), getCalendarSnapshot(), getModel(), registerPanelTool().
- Produces: прежние purchase(), releasePurchase({actor, transactionId}), resetPendingPurchase(), checkCalendar(), API окна и макросов.

- [ ] Проверить интеграцию с Main в памяти. После подтверждённого отказа `assert.equal(workflow.editable,true)`, остаток 1, строки сохранены. При несовпадении, тайм-ауте и неизвестном исходе `assert.equal(workflow.editable,false)`. Проверить успешную покупку, повтор после прерванной очистки, флаги, отмену и сброс, начальный и поздний Main, отказ регистрации и календаря, отсутствие Main, смену месяца и фильтры.
- [ ] Run: `node --test --test-concurrency=1 tests/purchase-*.test.mjs`. Expected: FAIL на подтверждённом отказе и посторонних событиях.
- [ ] На ГМ сверять данные резерва и терминальной записи. Сохранить путь старой компенсации и эпоху, исключить второй возврат, не обходить проверки из макросов. Изолировать методы Main. Отложить загрузку каталога и даты до окончания ready, фильтровать по ключу, полям и группе. Не менять обработку отдельных экземпляров.
- [ ] Run: те же тесты. Expected: PASS. Измерить 50 событий на каждом профиле 0/250, `assert.equal(calendarCalls,0)` для посторонних событий.

### Task 3: Быстрые энкаунтеры

**Files:** scripts/quick-encounter/quick-encounter-dnd5e-adapter.mjs, quick-encounter-integration.mjs, quick-encounter-app.mjs, quick-encounter-store.mjs в той же папке, tests/quick-encounter-*.test.mjs.

**Interfaces:**
- Consumes: текущий API Main для группы и прежнее хранилище schemaVersion 1.
- Produces: supportsQuickEncounterSystem(system), submissionFromChatMessage(message,session,dependencies), прежние сигнатуры запуска и событий.

- [ ] Проверить 5.2.x и 6.0.6, неподдерживаемые версии, author без speaker, карточки Item/Activity, явные ссылки и пустые UUID, смену владельца, повторы, стоимость `assert.equal(result.difficultyReduction,1.5)` для трёх зарядов и отсутствие второй заявки из урона. Для ревизии `assert.equal(renders,1)`.
- [ ] Run: `node --test --test-concurrency=1 tests/quick-encounter-*.test.mjs`. Expected: FAIL на 6.0.6.
- [ ] В одном адаптере нормализовать поля, источник, владение и расход. Исключить неподдерживаемую систему до чтения session. Объединить локальное обновление и приход той же ревизии. Сохранить восстановление, действие врага, цены и бюджет.
- [ ] Run: та же команда. Expected: PASS, старые 5.2.x также проходят.

### Task 4: Ядро v14, таблицы и выпуск Gen

**Files:** scripts/foundry-actor-adapter.mjs, scripts/encounter-simulator-app.mjs, scripts/npc/npc-table-builder.mjs, scripts/npc-generator-app.mjs, scripts/rebreya-gen.mjs, scripts/table-result.mjs, tools/build-npc-rolltable-pack.mjs, tests/npc-table-builder.test.mjs, tests/foundry14-compatibility.test.mjs, module.json, README.md.

**Interfaces:**
- Consumes: прежние точки API и флаги Gen, данные TableResult v13/v14.
- Produces: extractTableResultText(result) для обоих генераторов, прежняя модель CombatantModel, Gen 1.6.8.

- [ ] Зафиксировать `assert.equal(initiativeBonus,0)` для mod 2, total 0, также 7, −1, отсутствие итога. Проверить text, description, name, ссылку на документ и сохранение всех 4102 текстов, структуры и ключей. Извлекать только копию LevelDB.
- [ ] Run: `node --test --test-concurrency=1 tests/npc*.test.mjs tests/foundry14-compatibility.test.mjs`. Expected: FAIL на инициативе и старой схеме.
- [ ] Использовать конечный total. Обновить чтение таблиц и сборщик, сохранить строгую сверку канонического содержания. Использовать актуальные API с запасным путём. Обновить документацию и манифест.
- [ ] Run: та же команда, затем `node --test --test-concurrency=1 tests/*.test.mjs`, `git diff --check`. Expected: PASS. Проверить пути и версии, изолировать собственные изменения. Провести независимое ревью двух локальных изменений.

### Повтор после вытеснения квитанции

- [x] Воспроизвести потерю ответа, 65 последующих оплат, смену ГМ, сбой очистки, несовпадающие строки и резерв предыдущей эпохи. Сначала красная проверка на реальном сервисе и журнале Main в памяти.
- [x] Разделить резервирование для склада и запуск покупки. Повтор отдаёт подтверждённый исход без второго платежа либо блокирует небезопасную отправку. Учитывать незаконченные записи того же инициатора.
- [x] Сохранять итог только на активном ГМ при изменении соответствующего журнала. Проверять подписавшего, журнал, текущий флаг, суммы и идентичность покупки. Не изменять посторонние корзины и настройки.
- [x] Проверить получение предмета из компендиума, копии мирового предмета, неизвестный источник, израсходованное количество и 2024.
- [x] Повторить проверки расчётов и совместимости с Main на копиях данных. Оставить исполняемые файлы Main без изменений.

### Четвёртая проверка

- [x] Проверить замену Актора, изменение версии и данных во время подтверждения очистки. Заблокировать очистку изменившегося черновика.
- [x] Повторить прерванную закупку с корректными и испорченными квитанциями, разделённой стопкой и утратой другой строки. Сверять до отправки из Gen и сохранять прежний контракт Main.
