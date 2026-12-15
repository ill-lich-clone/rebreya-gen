# Торговые запасы в закупке — план реализации

> **For agentic workers:** Follow the tasks in order and verify each deliverable before moving on.

**Goal:** Добавить общее поселение и кость торговых запасов в окно закупки с проверкой предметов, календарным восстановлением и синхронизацией участников.

**Architecture:** `purchase-trade-reserves.mjs` хранит чистые правила; `purchase-settlement-store.mjs` читает world setting и выполняет сериализованные мутации на активном ГМ. Если тот не отвечает на протокол модуля, другой подключённый ГМ сохраняет состояние напрямую; `purchase-app.mjs` показывает состояние и отправляет действия. `rebreya-main` остаётся сервисом календаря, городов и покупки.

**Tech Stack:** Foundry VTT 13, ApplicationV2, native world settings/socket, `rebreya-main`, Node `node:test`.

**Spec:** `docs/superpowers/specs/2026-09-15-purchase-trade-reserves-design.md`

## Global Constraints

- Клиентские изменения требуют повышения `module.json.version` и проверки runtime-ссылок на прежнюю версию.
- Не смешивать покупку и продажу: автоматическое повышение кости при продаже вне текущего объёма.
- Успешная проверка наличия сразу добавляет модификатор редкости к штрафу следующего броска; покупка не добавляет его повторно.
- Сохранить текущий контракт черновика Actor и `rebreya-main.purchaseItemBasket`.
- Не затрагивать посторонние незакоммиченные файлы рабочего дерева.

---

### Task 1: Правила и сохранённое состояние

**Files:** `scripts/purchase/purchase-trade-reserves.mjs`, `scripts/purchase/purchase-core.mjs`, `tests/purchase-trade-reserves.test.mjs`, `tests/purchase-core.test.mjs`.

**Interfaces:** `normalizeSettlementContext(input, calendar)` выдаёт нормализованный world state; `resolveItemRarityPenalty(rarity)` выдаёт модификатор; строка черновика сохраняет редкость для UI, а ГМ проверяет её по исходному Item.

- [x] Написать failing tests для смены города, года/месяца, исчерпания, неизвестной редкости и редкости в черновике.
- [x] Реализовать только правила и нормализацию, сохранить старые строки черновика читаемыми.
- [x] Запустить `node --test tests/purchase-trade-reserves.test.mjs tests/purchase-core.test.mjs`.

### Task 2: Общее состояние и сокет

**Files:** `module.json`, `scripts/purchase/purchase-settlement-store.mjs`, `scripts/purchase/purchase-settlement-sync.mjs`, `scripts/rebreya-gen.mjs`, `tests/purchase-settlement-store.test.mjs`, `tests/purchase-panel-registration.test.mjs`.

**Interfaces:** store предоставляет `load`, `save`, `rollStock`, `recordPurchase`, `refreshMonth`, `loadCities`, `subscribe`; setting `shoppingSettlement` регистрируется один раз на `init`, socket listener — один раз на `ready`.

- [x] Написать failing tests на GM/player запрос и ответ, отсутствие ГМ, повтор транзакции, два одновременных действия, календарный reset и подмену отправителя сокета.
- [x] Реализовать подтверждаемые сокет-команды, проверку удостоверенного отправителя, валидацию патчей, сериализацию на ГМ, `onChange` для всех окон и асинхронный `getModel().cities`.
- [x] Включить `"socket": true` в manifest модуля и проверить это локальным тестом; сервер применит флаг после чтения обновлённого manifest.
- [x] Проверить, что бросок игрока читает черновик из данных Actor при ошибке неактивного flag scope и по-прежнему отклоняет Item вне черновика.
- [x] Проверить раздельные клиентские копии world setting: кость после броска видна в окнах через аутентифицированное socket-состояние до доставки setting update; старые и поддельные сообщения отклоняются.
- [x] Запустить `node --test tests/purchase-settlement-store.test.mjs tests/purchase-panel-registration.test.mjs`.

### Task 3: Бросок и успешная покупка

**Files:** `scripts/purchase/purchase-settlement-store.mjs`, `scripts/purchase/purchase-app.mjs`, `tests/purchase-trade-reserves.test.mjs`, `tests/purchase-app.test.mjs`.

**Interfaces:** `rollStock` возвращает снимок броска и сразу учитывает штраф редкости успешной проверки; `PurchaseWorkflow.purchase()` проводит корзину через `rebreya-main` без второго учёта запасов.

- [x] Написать failing tests: бросок разрешается на ГМ по исходному Item; к10−1, к10−2, к10−3 накапливаются после успехов; результат ≤1 понижает кость и сбрасывает штраф; покупка не учитывает его второй раз.
- [x] Оставить `PurchaseWorkflow.purchase()` с транзакцией `rebreya-main` и без второго учёта штрафа; ограничивать исчерпанный Item числом уже проверенных общих экземпляров.
- [x] Запустить `node --test tests/purchase-trade-reserves.test.mjs tests/purchase-app.test.mjs`.

### Task 4: UI, календарь и версия

**Files:** `scripts/purchase/purchase-app.mjs`, `scripts/rebreya-gen.mjs`, `styles/rebreya-gen.css`, `module.json`, `tests/purchase-app.test.mjs`.

**Interfaces:** окно 1180 × 720; город, УУ, текущая кость, штраф и дата в сайдбаре; ручная кость доступна только ГМ; кнопка броска в каждой подходящей строке.

- [x] Написать failing render tests для ручной кости ГМ, статуса исчерпания, реальных городов и доступности кнопок.
- [x] Завершить разметку и адаптивные колонки, включить календарное обновление и повысить версию модуля.
- [x] Показывать клиентам сохранённую общую кость до календарного сброса на ГМ, чтобы их локальный календарь не подменял к8 базовой к12.
- [x] Запустить focused tests и проверить отсутствие ссылок на прежнюю версию.

### Task 5: Итоговая проверка

**Files:** все затронутые файлы выше.

- [x] Запустить полный `node --test tests/*.test.mjs` и `git diff --check` после финальной правки кода.
- [x] В Foundry открыть окно через `game.modules.get("rebreya-gen").api.openPurchaseApp()`, проверить календарь, каталог 300 городов, кнопку броска, поддержку формулы к5 и вёрстку.
- [ ] Живую проверку после версии 1.6.7 выполнять только по отдельному запросу пользователя.
- [x] Проверить `git status --short` и ограниченный diff, оставить посторонние незакоммиченные файлы нетронутыми.

### Task 6: Общий запас экземпляров после истощения

**Files:** `purchase-trade-reserves.mjs`, `purchase-settlement-store.mjs`, `purchase-app.mjs`, локальные тесты закупки, `module.json`.

- [x] Считать один проверенный экземпляр после каждого броска, в том числе провального; после первого провала запретить только дальнейшие проверки этого Item.
- [x] Проверять количество в строке по одному экземпляру, останавливать серию на первом истощении и оставлять число в черновике прежним, чтобы игрок сам уменьшил его до общего остатка.
- [x] Перед `rebreya-main.purchaseItemBasket` резервировать общий остаток на активном ГМ по `transactionId`; позволять разным персонажам поделить пять экземпляров как 4 + 1 и отклонять шестой.
- [x] При retry использовать тот же резерв; возвращать экземпляры только после терминальной компенсации в журнале Main. При неопределённом исходе не сбрасывать pending identity.
- [x] Перенести сохранённый список исчерпанных Item версии 1.6.6 на количественный остаток по квитанциям бросков, очищать текущий запас при смене месяца или поселения и повысить версию модуля до 1.6.7.
- [x] Выполнить один полный локальный прогон и `git diff --check` после финальных изменений; живую Foundry не проверять.
