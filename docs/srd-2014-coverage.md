# Покрытие способностей SRD 2014

Rebreya Gen · dnd5e 6.0.6 · 12 декабря 2026 года

Поиск по UUID ведёт к конкретному исходному документу. Один идентификатор может принадлежать нескольким классам. Перевод названия не меняет соответствие. Список исходников сверяется на временных копиях двух компендиумов, включая 124 умения без Activity.

## Как читать результат

| Категория | Заклинания | Умения |
| --- | ---: | ---: |
| Действие или реакция | 194 | 43 |
| Пассивное правило или ресурс | 0 | 103 |
| Основное ядро симулятора | 7 | 15 |
| Выбор при развитии | 0 | 47 |
| Вне модели отдельного боя | 81 | 24 |
| Исключено по условию | 3 | 1 |
| Частично | 34 | 1 |
| Нет обработчика | 0 | 0 |
| **Всего** | **319** | **234** |

В категории «Частично» 35 записей. Перечисленные там упрощения могут изменить исход боя. Доля полных реализаций по этой таблице не вычисляется. Указан маршрут обработки основного эффекта. Наличие маршрута не подтверждает все варианты правил.

В конкретном бою учитываются подготовка заклинания, остатки ресурсов, доступность цели и геометрия. Потерянная связь с источником ресурса даёт дополнительное предупреждение. Когда распознанная авторская формула отличается от стандартной, адаптер сохраняет её и отмечает необходимость сверки.

## Границы модели

- Произвольные решения мастера, включая содержание внушения и результат божественного вмешательства, исключены. «Желание» исключено целиком.
- Подготовка до боя, отдых, предметы и длительные ритуалы не создают вымышленный урон. Ранее созданные объекты требуют данных в снимке. Для действий дольше одного раунда проверяется удержание концентрации там, где они разыгрываются в бою.
- Ограничены выбор форм, виды призываемых существ, действия и поведение призывов. Эффекты с выбором варианта используют заданную тактику. Отдельные ауры, стены, состояния и реакции используют упрощённые правила.
- Для проходов, святилищ, растений и объектов требуются сведения о местности. Произвольные свойства пейзажа из фоновой картинки не извлекаются. Материальные компоненты и доступность дорогих расходников проверяются не полностью.
- Проверки выполняются на данных из паков, моделях участников и боевом ядре. Переходы и последствия выборочно закреплены регрессионными тестами. Живой клиент Foundry в этой проверке не запускался.

Каталог — [sources.mjs](../scripts/srd/sources.mjs), правила — [rules.mjs](../scripts/srd/rules.mjs), интеграция — [effects.mjs](../scripts/srd/effects.mjs). [Тесты](../tests/srd-effects.test.mjs) сверяют таблицу с данными этих модулей. Для обновления используется функция coverageReport из [coverage.mjs](../tests/srd/coverage.mjs).

## Заклинания

| UUID | Идентификатор | Уровень | Категория | Действие или ограничение |
| --- | --- | --- | --- | --- |
| Compendium.dnd5e.spells.Item.4H6YgYdKgnX6ZQ8M | acid-arrow | 2 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.JLTQyqXEaJDrTXyW | acid-splash | 0 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.Opwh2PdX4runSBlm | aid | 2 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.7p9IuWrSWFgfyQo2 | alarm | 1 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.8RTDOt80u8aBv9qx | alter-self | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.hDOENzjuj5WpLq7B | animal-friendship | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.X8w9EzYLGc4vQ1H2 | animal-messenger | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.ohqAIBg6de989CIo | animal-shapes | 8 | Действие или реакция | Замена характеристик |
| Compendium.dnd5e.spells.Item.oyE5nVppa5mde5gT | animate-dead | 3 | Действие или реакция | Поднятие зомби из тел и скелетов из костей, приказ и продление контроля на сутки |
| Compendium.dnd5e.spells.Item.ATo0Eb63TDtnu6iA | animate-objects | 5 | Действие или реакция | Предметы сцены пяти размеров, приказ бонусным действием и возврат. Без карты предполагаются Крошечные предметы |
| Compendium.dnd5e.spells.Item.wXzkqpeFP8eWgJzK | antilife-shell | 5 | Частично | Оболочка сдерживает приближение живых существ. Особые виды естественной досягаемости не различаются. |
| Compendium.dnd5e.spells.Item.Eon0jzGzQRNluTPQ | antimagic-field | 8 | Частично | Поле подавляет магические эффекты, бонусы снаряжения и призывы. Концентрация и отсчёт времени сохраняются. Сложные превращения, изменения местности и особые свойства предметов учитываются частично. |
| Compendium.dnd5e.spells.Item.GJ2WYm3SQFR0winH | antipathy-sympathy | 8 | Вне модели отдельного боя | Наложение занимает один час |
| Compendium.dnd5e.spells.Item.ImlCJQwR1VL40Qem | arcane-eye | 4 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.a2KJHCIbY5Mi4Dmn | arcane-hand | 5 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.8cse7rit0oswRPUP | arcane-lock | 2 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.LTDNWoFVJNLjiiNa | arcane-sword | 7 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.RvEqsD89Zvd5yex4 | arcanists-magic-aura | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.TIoadMIsUKD4edXi | astral-projection | 9 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.4v2H3hHb3Ph9XLNd | augury | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.MCEpGpvovcXagwQS | awaken | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.95K2aUhAGV9qXjnf | bane | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.pxpb2eOB6bv4phAf | banishment | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.JPwIEfgUPVebr5AH | barkskin | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.ZU9d6woBdUP8pIPt | beacon-of-hope | 3 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.pO4zGe5LmFIYqJiL | bestow-curse | 3 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.DGONTFbk5eORs5qv | black-tentacles | 4 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.dLJhxDfeyOsc3zsY | blade-barrier | 6 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.8dzaICjGy6mTUaUr | bless | 1 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.pybg5MNc3lkerH4Y | blight | 4 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.zwGsAv6kmwzYGhh3 | blindness-deafness | 2 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.GSvLWcdCZLQkilXT | blink | 3 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.UDUnlfPsOAbq2RSE | blur | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.7UwUjJ6owIQkEPrs | shining-smite | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.5SuJewoa1CRWaj1F | burning-hands | 1 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.ehvmg9U9fcMEhE4z | call-lightning | 3 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.3MYDjS6k9IYL0aTj | calm-emotions | 2 | Частично | Только подавление испуга и очарования союзников |
| Compendium.dnd5e.spells.Item.QbTxN5dWIbYZ4jLU | chain-lightning | 6 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.eS7XnnApoxRxYXPs | charm-person | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.vrN18tbTw7io5MWd | chill-touch | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.KeunEkg1JYbOCOhV | circle-of-death | 6 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.cg50KpBkBdPK6vPL | clairvoyance | 3 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.h830iyqParFleNqR | clone | 8 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.LkvI11Uue774QBKZ | cloudkill | 5 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.LWTUqKkUQdMAmOe0 | color-spray | 1 | Действие или реакция | Общий запас хитов |
| Compendium.dnd5e.spells.Item.arzCrMRgcNiQuh43 | command | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.d54VDyFulD9xxY7J | commune | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.dp6xny4v8PDoIGjh | commune-with-nature | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.4dSvfvTy2ZIJ3K4k | comprehend-languages | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.P6f1PPKPd9BCb742 | compulsion | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.RpKjTlYASrfqUPVA | cone-of-cold | 5 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.9hQXdMSmerkTsHDe | confusion | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.1Drt0SHxbEAHxprN | conjure-animals | 3 | Действие или реакция | Группа зверей, которые также считаются феями. Число и ПО зависят от ячейки и выбора группы |
| Compendium.dnd5e.spells.Item.XT7nzJmVGgv73uaf | conjure-celestial | 7 | Действие или реакция | Небожитель с ПО до 4 или до 5 на девятой ячейке. Приказ и концентрация |
| Compendium.dnd5e.spells.Item.1LkZvINag7KqBmDR | conjure-elemental | 5 | Действие или реакция | Источник стихии, место, ПО и срок. При потере контроля элементаль становится враждебным |
| Compendium.dnd5e.spells.Item.yN3XZZujhR4aVvPa | conjure-fey | 6 | Действие или реакция | Фея или фея в облике зверя. При потере контроля становится враждебной до окончания срока |
| Compendium.dnd5e.spells.Item.KgEw3sDr39C6g8nY | conjure-minor-elementals | 4 | Действие или реакция | Группа малых элементалей по ПО и ячейке, приказы и отдельные ходы |
| Compendium.dnd5e.spells.Item.dEfSELiY1eO3cpX9 | conjure-woodland-beings | 4 | Действие или реакция | Группа фей, общая инициатива, приказы и отдельные ходы |
| Compendium.dnd5e.spells.Item.dSTu1MaPhBqPITwM | contact-other-plane | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.CjIq8Ed7bu3vVwT1 | contagion | 5 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.4smlOvpF5AQHcyg1 | contingency | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.MK6gpQMeDFo0cP9f | continual-flame | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.7fFHlBk3UNX8gPKL | control-water | 4 | Частично | Разыгрывается водоворот в явно заданном водоёме от 50 × 50 футов глубиной от 25 футов. Прочие формы управления водой не применяются. |
| Compendium.dnd5e.spells.Item.ZPd73HtKF3At11jh | control-weather | 8 | Вне модели отдельного боя | Накладывается 10 минут, ещё 1к4 × 10 минут занимает изменение погоды. |
| Compendium.dnd5e.spells.Item.Ek45cBpVXvJdv1Qy | counterspell | 3 | Действие или реакция | Реакция |
| Compendium.dnd5e.spells.Item.BV0mpbHh29IbbIj5 | create-food-and-water | 3 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.E4NXux0RHvME1XgP | create-undead | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.a3XtAO5n2GrqiAh5 | create-or-destroy-water | 1 | Частично | Туман рассеивается внутри куба. Дождь и наполнение сосудов не моделируются. |
| Compendium.dnd5e.spells.Item.lnaGnxMzpYnbw1uU | creation | 5 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.uUWb1wZgtMou0TVP | cure-wounds | 1 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.CAxSzHWizrafT033 | dancing-lights | 0 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.S7VbUetIfVT7B6Eq | darkness | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.hJ6ZiA3fpoY8v9cp | darkvision | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.BP3GCwa66IAw1yTG | daylight | 3 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.VtCXMdyM6mAdIJZb | death-ward | 4 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.AoTTjapz1FsGOIZz | delayed-blast-fireball | 7 | Частично | Перенос бусины не моделируется |
| Compendium.dnd5e.spells.Item.xNM9CzQQr2CieM4B | demiplane | 8 | Частично | Заклинатель укрывается за дверью на соседней стене. Содержимое полуплана и другие посетители не моделируются. |
| Compendium.dnd5e.spells.Item.Mzh95utKDPIrjiH8 | detect-evil-and-good | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.ghXTfe7sgCbgf1Q8 | detect-magic | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.2skfDtglk1mGrb3l | detect-poison-and-disease | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.ppWAAEul0QHtm4er | detect-thoughts | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.A4RsPuSvB9wFtz1j | dimension-door | 4 | Действие или реакция | Перемещение |
| Compendium.dnd5e.spells.Item.A3q2gTNqG6fvNGrv | disguise-self | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.HBHbOGKNVVprSlwn | disintegrate | 6 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.TkJ8Wtg1L7TZtspm | dispel-evil-and-good | 5 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.15Fa6q1nH27XfbR8 | dispel-magic | 3 | Действие или реакция | Прерывание магии |
| Compendium.dnd5e.spells.Item.XqzXSKNR75ZdYTA9 | divination | 4 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.8MICCMeOXT3aJUy9 | divine-favor | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.T1vpZLam7LezjToj | divine-word | 7 | Действие или реакция | Порог текущих хитов |
| Compendium.dnd5e.spells.Item.LrPvWHBPmiMQQsKB | dominate-beast | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.eEpy1ONlXumKS1mp | dominate-monster | 8 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.91Sw6vOIaO7U8DvM | dominate-person | 5 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.kSPRpeIx3w3nihrF | dream | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.SbSvZKkJASyk8jKo | druidcraft | 0 | Частично | Зажигание и тушение обычного пламени на карте и токенах, тихий звук. Прочие трюки не моделируются |
| Compendium.dnd5e.spells.Item.x5JNBSyIBBZsjcGT | earthquake | 8 | Частично | Учитываются толчки, труднопроходимая местность и концентрация. Разломы и разрушения построек зависят от решений мастера. |
| Compendium.dnd5e.spells.Item.Z9p1vezIn95jw1Yw | eldritch-blast | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.9eOZDBImVKxbeOyZ | enhance-ability | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.WahI41a3goVUg0x1 | enlarge-reduce | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.gMrWeG8fMDPRFiVe | entangle | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.30ZgXtijJVCxQk5N | enthrall | 2 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.PQuEgKyCdovOvhqN | etherealness | 7 | Частично | Вход, вертикальное перемещение и возврат в границах уровня. Отдельные карты иных планов не создаются, не все длительные области поддерживают смену плана. |
| Compendium.dnd5e.spells.Item.zPGohqJRir6MyQ3U | expeditious-retreat | 1 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.ZRqu3Xh9FmlBCZGy | eyebite | 6 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.7Fw7Bf1k3xxDVr5L | fabricate | 4 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.nqBDWkVOfcGZt4YU | faerie-fire | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.SAj03P2WBDiWu7zu | faithful-hound | 4 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.7e3QXF10hLNDEdr6 | false-life | 1 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.XXUDGFELgoskdOD0 | fear | 3 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.pub0OWVEB71XQx1n | feather-fall | 1 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.hYCrN82dMJFuJODB | befuddlement | 8 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.JGT5bNqu9REL7Fuz | find-familiar | 1 | Вне модели отдельного боя | Нужны длительная подготовка и сведения о ранее созданном существе или знаке |
| Compendium.dnd5e.spells.Item.5eh2HFbS13078Y3H | find-steed | 2 | Вне модели отдельного боя | Нужны длительная подготовка и сведения о ранее созданном существе или знаке |
| Compendium.dnd5e.spells.Item.KrM3oHVv13RAALrS | find-traps | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.cYI4RNNjI5GAmLhy | find-the-path | 6 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.HPvZm8YJO91k6Qdg | finger-of-death | 7 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.EOmsUcFQJTfG2oio | fire-bolt | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.avD5XUtkBPQQR97c | fire-shield | 4 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.J3uILDYS7MiOfmTJ | fire-storm | 7 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.ztgcdrWPshKRpFd0 | fireball | 3 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.Advtckpz1B733bu9 | flame-blade | 2 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.5e1xTohkzqFqbYH4 | flame-strike | 5 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.FjYE214HTERCRZNm | flaming-sphere | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.kozNy29b0X6exFhY | flesh-to-stone | 6 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.bnjXlk13ZRJuf5d0 | floating-disk | 1 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.yfbK8gZqESlaoY5t | fly | 3 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.IBJmWjzbQGu7M4UX | fog-cloud | 1 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.64D1gNZ4hx7SWG2x | forbiddance | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.Y7uWUO4yqUN0JKl0 | forcecage | 7 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.6HEEhLdJz32TL4Js | foresight | 9 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.da0a1t2FqaTjRZGT | freedom-of-movement | 4 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.MImfWCzEPRMYD3Xp | freezing-sphere | 6 | Частично | Мгновенный взрыв без создания снаряда и заморозки воды |
| Compendium.dnd5e.spells.Item.2IWiZAJtOGDoKjiz | gaseous-form | 3 | Частично | Полёт, ограничения действий и защита от физических атак. Щели и непроницаемые жидкости не различаются. |
| Compendium.dnd5e.spells.Item.XbwGq5kDJNvAxNXV | gate | 9 | Частично | Врата требуют двух размеченных областей на разных планах одной сцены. Призыв по истинному имени не разыгрывается. |
| Compendium.dnd5e.spells.Item.JQyigMNPiDnGI18b | geas | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.n4JDcFKe5ikzYmAc | gentle-repose | 2 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.czXrVRx6XYRWsHAi | giant-insect | 4 | Действие или реакция | Замена характеристик |
| Compendium.dnd5e.spells.Item.1RzxKZzkQOoioxPj | glibness | 8 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.WmQpxfjZwF3MGUby | globe-of-invulnerability | 6 | Частично | Неподвижная сфера блокирует направленные заклинания. Границы пересекающихся длительных эффектов учитываются частично. |
| Compendium.dnd5e.spells.Item.pB7XVYwdGNcUG935 | glyph-of-warding | 3 | Вне модели отдельного боя | Нужны длительная подготовка и сведения о ранее созданном существе или знаке |
| Compendium.dnd5e.spells.Item.Qf6CAZkc7ms4ZY3e | goodberry | 1 | Действие или реакция | Десять ягод на 24 часа. Союзники рядом могут взять и съесть ягоду за действие. Ученик жизни учитывается при создании |
| Compendium.dnd5e.spells.Item.etgcR9wqmrhyZ0tx | grease | 1 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.tEpDmYZNGc9f5OhJ | greater-invisibility | 4 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.WzvJ7G3cqvIubsLk | greater-restoration | 5 | Частично | Не все проклятия и потери характеристик представлены в снимке |
| Compendium.dnd5e.spells.Item.TgHsuhNasPbhu8MO | guardian-of-faith | 4 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.yw0tYQkOMCgKZ8Ur | guards-and-wards | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.P7mF2MxSuVJwHRRY | guidance | 0 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.7buEm5KhI5lP8m1z | guiding-bolt | 1 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.FSMy6VAjDnXY9vWz | gust-of-wind | 2 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.SLxA9QhrggTz0taU | hallow | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.sTIkQK7KuQNOyY0C | hallucinatory-terrain | 4 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.tMH6Ivn4GmE1naMj | harm | 6 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.Szvk5FEVQW3uhJi5 | haste | 3 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.qcYitWoSMTnKkzM1 | heal | 6 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.o8Dh7fblk1d16tnO | healing-word | 1 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.2yHXEcrRbadZDr5M | heat-metal | 2 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.22dPoeXfaaAv4K3h | hellish-rebuke | 1 | Действие или реакция | Реакция |
| Compendium.dnd5e.spells.Item.mgFqi0ev8f7Ut19y | heroes-feast | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.ge3Saet9zPTDyaoL | heroism | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.BQk5Row4NymMnUQl | hideous-laughter | 1 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.l9Ju5KE7bbn3WpTm | hold-monster | 5 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.3Lo9boi7P2ro6QV4 | hold-person | 2 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.j8S49Rea8b1640Zi | holy-aura | 8 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.0xmXiPiuYws1OGcX | hunters-mark | 1 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.6g3WLOZ2u0EbaLAd | hypnotic-pattern | 3 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.WN2LWEljYU6QqnRH | ice-storm | 4 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.3OZnNhunvRtPOQmH | identify | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.82jM6qD9axLJsTrH | illusory-script | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.ZVnL9L8v1KC9TBF4 | imprisonment | 9 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.pV04y1iXoWiom6bp | incendiary-cloud | 8 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.ksaaTxIbKx2sJfia | inflict-wounds | 1 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.OVikYmSdHliAG2YD | insect-plague | 5 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.SgrEKiC6dAtvy6Pz | instant-summons | 6 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.1N8dDMMgZ1h1YJ3B | invisibility | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.TfRzwEgBHHkCc6Ql | irresistible-dance | 6 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.ZrTc23tToJ0JpH2h | jump | 1 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.1nhIxh0DsJsntCfj | knock | 2 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.W4Qx5z0id6da0vqg | legend-lore | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.F0GsG0SJzsIOacwV | lesser-restoration | 2 | Действие или реакция | Снятие состояний |
| Compendium.dnd5e.spells.Item.MRxldJd6C4bsBo3O | levitate | 2 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.Bnn9Nzajixvow9xi | light | 0 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.IyikgTEOTv701jgQ | lightning-bolt | 3 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.Iv2qqSAT7OkXKPFx | locate-animals-or-plants | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.gXtzz9t1DTzJeLr4 | locate-creature | 4 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.SleYkHovQ8NagmeV | locate-object | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.B0pnIcc52O6G8hi8 | longstrider | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.CKZTpZlxj7hjjo2H | mage-armor | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.Utk1OQRwYkMkFRD3 | mage-hand | 0 | Частично | Отдельные действия создания и управления. Обычные двери и перенос предметов до 10 фунтов. Содержимое ёмкостей не моделируется |
| Compendium.dnd5e.spells.Item.y8A4HfTwd93ypdEz | magic-circle | 3 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.ej6wyY4G1gOcb1U6 | magic-jar | 6 | Частично | Тело, сосуд, одержимость и рассеивание. Без проверки стоимости сосуда и добровольного переселения |
| Compendium.dnd5e.spells.Item.41JIhpDyM9Anm7cs | magic-missile | 1 | Действие или реакция | Дротики и реакция защиты |
| Compendium.dnd5e.spells.Item.7v06rdmUakoTk1LQ | magic-mouth | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.Sgjrf8qqv97CCWM4 | magic-weapon | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.pn4SnsFDvYDiE6rC | magnificent-mansion | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.nslx2nT3p4lNkmdp | major-image | 3 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.Pyzmm8R7rVsNAPsd | mass-cure-wounds | 5 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.Y6oItIuhOJZ0i0FC | mass-heal | 9 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.34ddoYIrnOZ2GFYi | mass-healing-word | 3 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.5OGFdJw35QXp6mh6 | mass-suggestion | 6 | Исключено по условию | Содержание внушения и последствия определяет мастер |
| Compendium.dnd5e.spells.Item.clwv2PWOcT822hlr | maze | 8 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.64uo4fHriHLjRUrX | meld-into-stone | 3 | Частично | Заклинатель укрывается до следующего хода в размеченной каменной стене подходящего размера. Разрушение камня не моделируется. |
| Compendium.dnd5e.spells.Item.kjmjY0zlE6IEiQVL | mending | 0 | Частично | Только Лечащая машина. Требуется минута непрерывного сотворения и Кость Хитов цели. Ремонт предметов вне боя. |
| Compendium.dnd5e.spells.Item.icZokbgV1jIMpNCv | message | 0 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.mF52ldF79Cr7wfQo | meteor-swarm | 9 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.bllEWfm9xfEKynhv | mind-blank | 8 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.oIzA2MEHwxhtQneU | minor-illusion | 0 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.f38w5rd9SgdmWc6F | mirage-arcane | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.X4c8xCkmF8U9HUMz | mirror-image | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.MBMaQLwoy05qzMJ3 | mislead | 5 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.wqfAVANuQonNBgnL | misty-step | 2 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.r3243JU4AyQJyfX4 | modify-memory | 5 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.bV3yun6MIuFj71Er | moonbeam | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.yI0XWIgI0IGGsR3R | move-earth | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.aU62xVUBYkAQWIHv | nondetection | 3 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.pRMvmknwLf2tdMTj | pass-without-trace | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.d9MwcXi7Il3HROXd | passwall | 5 | Частично | Проход шириной 5 футов требует разметки материала и толщины стены. Пол и потолок недоступны. |
| Compendium.dnd5e.spells.Item.BYNvBJzHcF5VJhXw | phantasmal-killer | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.wpx42mtoZ5BmXRs1 | phantom-steed | 3 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.fkREcytuZ8sngWtC | planar-ally | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.42O2aNBW7vK90gTL | planar-binding | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.J6Jpw5XzB5aTeqnz | plane-shift | 7 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.YWtwzp6ZnQJMEmVW | plant-growth | 3 | Действие или реакция | Обычные растения на снимке, исключения и четырёхкратная стоимость движения |
| Compendium.dnd5e.spells.Item.g2u9PYfqWQAyg9OI | poison-spray | 0 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.04nMsTWkIFvkbXlY | polymorph | 4 | Действие или реакция | Замена характеристик |
| Compendium.dnd5e.spells.Item.dmvaMLFWFtv0qx0S | power-word-kill | 9 | Действие или реакция | Порог текущих хитов |
| Compendium.dnd5e.spells.Item.35j2QIMmIk6aEdxj | power-word-stun | 8 | Действие или реакция | Порог текущих хитов |
| Compendium.dnd5e.spells.Item.MOEmz9N0j0QPkKEE | prayer-of-healing | 2 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.udsLtG0BugXHR2JQ | prestidigitation | 0 | Частично | Зажигание и тушение обычного пламени на карте и токенах, тихий звук. Прочие трюки не моделируются |
| Compendium.dnd5e.spells.Item.eGMhwmuleAM46C6L | prismatic-spray | 7 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.jmfu8zj4zjjzUbeh | prismatic-wall | 9 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.NJgxf7pmSsBArIG7 | private-sanctum | 4 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.eCPQuQkIabFKTl9u | produce-flame | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.bA2sk9eMKBeY7EPD | programmed-illusion | 6 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.ePhRKHXRE7l1sEoQ | project-image | 7 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.j8NtLXOOJ3GAKF8I | protection-from-energy | 3 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.xmDBqZhRVrtLP8h2 | protection-from-evil-and-good | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.MAxM77CDUu8dgIRQ | protection-from-poison | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.Kn7K5PtYUJAKZTTp | purify-food-and-drink | 1 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.AGFMPAmuzwWO6Dfz | raise-dead | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.ODhLKBxLnvvLOnw1 | ray-of-enfeeblement | 2 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.ctW81uiX56xZR2c5 | ray-of-frost | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.9kGrFXnLiRg3Xnbo | regenerate | 7 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.zMEo5DKK8uxsuWnq | reincarnate | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.XZhdgVK3cLoxNCQl | remove-curse | 3 | Частично | Снимает гниль мумии, Наложение проклятия и разрывает настройку на Топор берсерка. Остальные проклятые предметы пока не учтены |
| Compendium.dnd5e.spells.Item.1ADstb0Xec6HHRcU | resilient-sphere | 4 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.dl8YwvMboBqX2OC4 | resistance | 0 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.jhhT9PsHy5A7EojO | resurrection | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.ERCv7yuRkQ0YjGx6 | reverse-gravity | 7 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.LmRHHMtplpxr9fX6 | revivify | 3 | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.spells.Item.ap4dmtshjEbwU3Ts | rope-trick | 2 | Частично | Заклинатель использует короткую верёвку и укрывается до следующего хода. Вход других существ не разыгрывается. |
| Compendium.dnd5e.spells.Item.n9pJzTDsAwQxJVRl | sacred-flame | 0 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.gvdA9nPuWLck4tBl | sanctuary | 1 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.7u2obDvuvtZBkTfq | scorching-ray | 2 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.fVbCxFRaORalHB20 | scrying | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.8sgwRh8NUNkn9Vi0 | secret-chest | 4 | Вне модели отдельного боя | Путешествие, предметы или подготовка вне сражения |
| Compendium.dnd5e.spells.Item.DQzlB5Y3k791W5bH | see-invisibility | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.mbFw57uyfLkyiw5k | seeming | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.GtGjNjPBgUHxGYAD | sending | 3 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.wvLbtemkH8gyBpdc | sequester | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.N2UEFq8X5LRsLcOZ | shapechange | 9 | Частично | Доступны звери из каталога SRD. Другие типы существ, предметы и превращение навсегда не моделируются |
| Compendium.dnd5e.spells.Item.wJKpSvSTbSkTjqyb | shatter | 2 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.jZ6JNykRtdQ90MOo | shield-of-faith | 1 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.z1mx84ONwkXKUZd7 | shield | 1 | Основное ядро симулятора | Эффект обрабатывает основной симулятор |
| Compendium.dnd5e.spells.Item.VzgFzcmocr1X1cp4 | shillelagh | 0 | Действие или реакция | Боевое правило не реализовано |
| Compendium.dnd5e.spells.Item.XvbiNhNqXXIFisIy | shocking-grasp | 0 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.5VhqFROQYjr1P9lp | silence | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.BrBZdCCrJRIVg7YX | silent-image | 1 | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.spells.Item.jccbeBIfLrqEZnDP | simulacrum | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.KhwiSi9fwVfUPtku | sleep | 1 | Действие или реакция | Общий запас хитов |
| Compendium.dnd5e.spells.Item.dhqBY4TvVjxVmOZd | sleet-storm | 3 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.yqUDoxk4x0NWG5Bz | slow | 3 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.8zT7njvqbpXs4Cel | spare-the-dying | 0 | Действие или реакция | Снятие состояний |
| Compendium.dnd5e.spells.Item.aL1F8fvYLtNzUbKu | speak-with-animals | 1 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.I2LUSF5ogc7Bj62e | speak-with-dead | 3 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.2VXGS206tuChoeXy | speak-with-plants | 3 | Частично | Одна команда растениям в 30 футах, включая освобождение от Опутывания. Последующие поручения не моделируются. |
| Compendium.dnd5e.spells.Item.KJRVzeMQXPj8Gtyx | spider-climb | 2 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.9gYGkrL6qFTsE6fw | spike-growth | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.uCud2s4TjMfjiXUb | spirit-guardians | 3 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.JbxsYXxSOTZbf9I0 | spiritual-weapon | 2 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.TwlD4PLcltv7Xh7j | stinking-cloud | 3 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.QvGcdRUSNRKEQJlK | stone-shape | 4 | Частично | Создаётся проход только в размеченной каменной стене тоньше 5 футов. Изготовление предметов не моделируется. |
| Compendium.dnd5e.spells.Item.ReMbjfeOKoSj3O79 | stoneskin | 4 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.7KjExw0kmuqERa7C | storm-of-vengeance | 9 | Частично | Без гашения огней и особых эффектов ветра |
| Compendium.dnd5e.spells.Item.zMAWdyc8UVb37BK4 | suggestion | 2 | Исключено по условию | Содержание внушения и последствия определяет мастер |
| Compendium.dnd5e.spells.Item.2RC0EyvBLPH88PZF | sunbeam | 6 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.hzK7FQya0BDjSmLE | sunburst | 8 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.B2kbmgbA2WQR00kx | symbol | 7 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.HQfd7jJyULIoGxrZ | telekinesis | 5 | Частично | Поднятие и удержание существа, свободные и удерживаемые предметы и двери. Снятие надетых предметов и тонкие манипуляции инструментами ограничены |
| Compendium.dnd5e.spells.Item.uAwtVZkiSTyP6ORB | telepathic-bond | 5 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.L4J89JXqbKs6puEV | teleport | 7 | Частично | Группа переносится в видимую точку сцены. Похожие места и перенос за границы требуют решения мастера. |
| Compendium.dnd5e.spells.Item.8aWtP5hcrmcEesBW | teleportation-circle | 5 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.MUO1uYN7JR1hm4dR | thaumaturgy | 0 | Частично | Двери, мгновенный звук, изменение яркости пламени и усиленный голос с сигналом подкреплению. Внешний вид глаз, мерцание, цвет огня и безвредная дрожь пола не разыгрываются |
| Compendium.dnd5e.spells.Item.WTbOQBsarsL1LuXJ | thunderwave | 1 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.JYuRBwxpoFhXduvD | time-stop | 9 | Действие или реакция | Ограничение действий |
| Compendium.dnd5e.spells.Item.NXWWWgHtWb7Nv21F | tiny-hut | 3 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.gopnZvS0c2jD5FP8 | tongues | 3 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |
| Compendium.dnd5e.spells.Item.s7nXgot5gGZVcMrv | transport-via-plants | 6 | Частично | Нужны размеченные крупные растения и известный заклинателю выход на том же плане текущей сцены. |
| Compendium.dnd5e.spells.Item.DUBgwHPakcLDkB6W | tree-stride | 5 | Действие или реакция | Два отмеченных живых дерева одной породы подходящего размера на уровне. До 500 футов, раз за раунд за 10 футов перемещения. |
| Compendium.dnd5e.spells.Item.QbQZKoXOgHWN06aa | true-polymorph | 9 | Частично | Доступны звери из каталога SRD. Другие типы существ, предметы и превращение навсегда не моделируются |
| Compendium.dnd5e.spells.Item.qLeEXZDbW5y4bmLY | true-resurrection | 9 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.XzkJpE6XpZfKjODD | true-seeing | 6 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.mGGlcLdggHwcL7MG | true-strike | 0 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.ccduLIvutyNqvkgv | unseen-servant | 1 | Частично | Приказ бонусным действием, двери и перенос до 30 фунтов по 15 футов за приказ. Нет отдельной цели для урона и длительных поручений |
| Compendium.dnd5e.spells.Item.UfHQhA54M4323gVO | vampiric-touch | 3 | Действие или реакция | Бросок атаки и урон |
| Compendium.dnd5e.spells.Item.cdrYKaFi98YWaBMw | vicious-mockery | 0 | Действие или реакция | Спасбросок и урон |
| Compendium.dnd5e.spells.Item.X3DrXgxjwI2dvkD6 | wall-of-fire | 4 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.o9ZCvuD2B1OTcubb | wall-of-force | 5 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.fzZnVKLmBMo2f5up | wall-of-ice | 6 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.NmoRmM1mhuM3pqnY | wall-of-stone | 5 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.AQsBc94ES7W7s7iG | wall-of-thorns | 6 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.JVhKeanAXZH62DrF | warding-bond | 2 | Действие или реакция | Временное усиление |
| Compendium.dnd5e.spells.Item.13uVuBQP6VaiSPvC | water-breathing | 3 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.YBda6nLKjxdT1LbS | water-walk | 3 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.UJJu9c2UvCzVljiP | web | 2 | Действие или реакция | Область действия |
| Compendium.dnd5e.spells.Item.Wl2vtJ4hCt2tpWfR | weird | 9 | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.spells.Item.8PJAsHmbu6UgDHC0 | wind-walk | 6 | Вне модели отдельного боя | Длительная подготовка, не разыгрывается как одно действие в бою |
| Compendium.dnd5e.spells.Item.ew6GA8dJy2spQmFW | wind-wall | 3 | Действие или реакция | Действие в пределах сцены |
| Compendium.dnd5e.spells.Item.3okM6Gn63zzEULkz | wish | 9 | Исключено по условию | По выбору мастера заклинание исключено из симуляции |
| Compendium.dnd5e.spells.Item.76C0FdcxlU8F9Rl2 | word-of-recall | 6 | Частично | Требуется заранее отмеченное святилище на этой сцене. Вне снимка переноса нет. |
| Compendium.dnd5e.spells.Item.CylBa7jR8DSbo8Z3 | zone-of-truth | 2 | Вне модели отдельного боя | Сведения, общение или маскировка на листе персонажа |

## Умения

| UUID | Идентификатор | Контекст | Категория | Действие или ограничение |
| --- | --- | --- | --- | --- |
| Compendium.dnd5e.classfeatures.Item.s0Cc2zcX0JzIgam5 | ability-score-improvement | general | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.sPy2OLoN7JaAcMl4 | ability-score-improvement | fighter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.v7MxFuTAgOsmxZCD | ability-score-improvement | rogue | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.xF1VTcJ3AdkbTsdQ | action-surge | fighter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.kYJsED0rqqqUcgKz | additional-fighting-style | champion | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.myBu3zi5eYvQIcuy | additional-magical-secrets | lore | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.2fyuw7MiCnocDeAU | agonizing-blast | invocation | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.e0uTcFPpgxjIyUW9 | arcane-recovery | wizard | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.AEWr9EMxy5gj4ZFT | arcane-tradition | wizard | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.ip4bvmGoz3qkoqes | archdruid | druid | Пассивное правило или ресурс | Компоненты заклинаний друида в обычном и зверином облике, Дикий облик без ограничения числа применений у Архидруида |
| Compendium.dnd5e.classfeatures.Item.8YwPFv3UAPjWVDNf | archery | style | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.alUqO6c6OEKFQJdb | armor-of-shadows | invocation | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.QEuH5TeBN4PPYT2g | ascendant-step | invocation | Действие или реакция | Левитация на себя без ячейки с последующим изменением высоты за перемещение |
| Compendium.dnd5e.classfeatures.Item.nahSkBO6LH4HkpaT | aura-of-courage | paladin | Пассивное правило или ресурс | Защита от контроля с учётом действующих аур, ярости и вида существа |
| Compendium.dnd5e.classfeatures.Item.M2DxVsgLeZgXOznT | aura-of-devotion | devotion | Пассивное правило или ресурс | Защита от контроля с учётом действующих аур, ярости и вида существа |
| Compendium.dnd5e.classfeatures.Item.carGDhkIdoduTC0I | aura-of-protection | paladin | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.ILhzFHiRrqgQ9dFJ | bard-college | bard | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.hpLNiGq7y67d2EHA | bardic-inspiration | bard | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.61kXR1sniXHjvN17 | beast-speech | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.xvgPu1O57DgXCM86 | beast-spells | druid | Пассивное правило или ресурс | Компоненты заклинаний друида в обычном и зверином облике, Дикий облик без ограничения числа применений у Архидруида |
| Compendium.dnd5e.classfeatures.Item.eNvpIaSnJUdF8fHl | beguiling-influence | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.KygHql3cTj4IRrvZ | bewitching-whispers | invocation | Действие или реакция | Одно применение за ячейку Договора до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.yv49QN6Bzqs0ecCs | blessed-healer | life | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.fjsBk7zxoAbLf8ZI | blindsense | rogue | Пассивное правило или ресурс | Дальность, слух и освещение. Обнаружение местоположения отделено от видимости |
| Compendium.dnd5e.classfeatures.Item.lT8GsPOPgRzDC3QJ | bonus-cantrip | land | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.e9ytGikyLFgwZ5wi | bonus-proficiencies | lore | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.68bYIOvx6rIqnlOW | bonus-proficiency | life | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.CFIYXDmbmSP8BXjN | book-of-ancient-secrets | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.L94gyvNpUhUe0rwh | brutal-critical | barbarian | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.zElYrOcCFFMhB6Xl | careful-spell | metamagic | Пассивное правило или ресурс | Выбор союзников на ход наложения и одной цели для первого спасброска с помехой. Поддерживается отложенное срабатывание в области. |
| Compendium.dnd5e.classfeatures.Item.Phy02H5x0TKHd7T3 | chains-of-carceri | invocation | Действие или реакция | Без ячейки. Одна попытка на каждую цель из числа небожителей, исчадий и элементалей до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.8M7uOPhbTxoxxJSo | channel-divinity | paladin | Пассивное правило или ресурс | Общий запас применений для связанных приёмов |
| Compendium.dnd5e.classfeatures.Item.YpiLQEKGalROn7iJ | channel-divinity | cleric | Пассивное правило или ресурс | Общий запас применений для связанных приёмов |
| Compendium.dnd5e.classfeatures.Item.hEymt45rICi4f9eL | channel-divinity-preserve-life | life | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.classfeatures.Item.xNN0JMKqlG4hKVYu | channel-divinity-sacred-weapon | devotion | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.r91UIgwFdHwkXdia | channel-divinity-turn-undead | cleric | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.classfeatures.Item.ZdwGlsJNtc7pGFCd | channel-divinity-turn-the-unholy | devotion | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.classfeatures.Item.YiK59gWSlcQ6Mbdz | circle-spells | land | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.U7BIPVPsptBmwsnV | restoring-touch | paladin | Действие или реакция | Прерывание магии |
| Compendium.dnd5e.classfeatures.Item.5gx1O0sxK08awEO9 | colossus-slayer | hunter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.SEJmsjkEhdAZ90ki | countercharm | bard | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.01pcLg6PRu5zGrsb | cunning-action | rogue | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.5zPmHPQUne7RDfaU | cutting-words | lore | Пассивное правило или ресурс | Острое словцо при атаке, проверке характеристики или броске урона с учётом слышимости, видимости, иммунитета и общей кости |
| Compendium.dnd5e.classfeatures.Item.vt31lWAULygEl7yk | danger-sense | barbarian | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.Jv0zu4BtUi8bFCqJ | dark-ones-blessing | fiend | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.OQSb0bO1yDI4aiMx | dark-ones-own-luck | fiend | Пассивное правило или ресурс | Проверки характеристик, владения, замена результата и общие ресурсы умений |
| Compendium.dnd5e.classfeatures.Item.zSlV0O2rQMdoq6pB | defense | style | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.WgQrqjmeyMqDzVt3 | defensive-tactics | hunter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.mzweVbnsJPQiVkAe | deflect-attacks | monk | Пассивное правило или ресурс | Отражение снарядов реакцией. При свободной руке возможен бросок за 1 ци на 20/60 футов. Для пользовательских ударов без признака снаряда доступно только снижение урона |
| Compendium.dnd5e.classfeatures.Item.NMy4piwXIpLjYbRE | sear-undead | cleric | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.3sN91lT1R3oxcDKd | devils-sight | invocation | Пассивное правило или ресурс | Дальность, слух и освещение. Обнаружение местоположения отделено от видимости |
| Compendium.dnd5e.classfeatures.Item.7D2EkLdISwShEDlN | disciplined-survivor | monk | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.jF8AFfEMICIJnAkR | disciple-of-life | life | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.DZpAa3LzMNBexbmX | distant-spell | metamagic | Пассивное правило или ресурс | Удвоение дистанции или 30 футов вместо касания. Дистанция срабатывания реакции не меняется |
| Compendium.dnd5e.classfeatures.Item.x637K2Icp2ZFM1TB | divine-domain | cleric | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.dY9yrqkyEDuF0CG2 | divine-health | paladin | Пассивное правило или ресурс | Иммунитет к болезням, в том числе при магическом заражении |
| Compendium.dnd5e.classfeatures.Item.eVXqHn0ojWrEuYGU | divine-intervention | cleric | Исключено по условию | Результат вмешательства определяет мастер |
| Compendium.dnd5e.classfeatures.Item.E8ozg8avUVOX9N7u | divine-sense | paladin | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.ySMPQ6zNSlvkrl2f | divine-smite | paladin | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.T6u5z8ZTX6UftXqE | divine-strike | life | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.Gsha4bl0apxqspFy | draconic-presence | draconic | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.classfeatures.Item.MW1ExvBLm8Hg82aA | draconic-resilience | draconic | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.EZsonMThTNLZq35j | dragon-ancestor | draconic | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.3647zjKSE9zFwOXc | dragon-wings | draconic | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.classfeatures.Item.QBk1RsuTIEF4GEBC | dreadful-word | invocation | Действие или реакция | Наложение проклятия или Смятение за ячейку Договора один раз до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.u6Du2P9s81SWuGbi | druid-circle | druid | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.LzJ5ayHt0OlSVGxi | druidic | druid | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.hCop9uJrWhF1QPb4 | dueling | style | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.8MlxM2nEfE3Q0EVk | eldritch-invocations | warlock | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.0C04rwyvoknvFYiy | eldritch-master | warlock | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.bbUEsCPTLzbbwK6o | eldritch-sight | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.r01WtcxTg4yTHm9m | eldritch-spear | invocation | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.x6eEZ9GUsuOcEa3G | elemental-affinity | draconic | Пассивное правило или ресурс | Харизма к одному броску урона выбранной стихии. Сопротивление на час за очко чародейства при видимой угрозе |
| Compendium.dnd5e.classfeatures.Item.L7nJSRosos8sHJH9 | elusive | rogue | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.7O85kj6uDEG5NzUE | empowered-evocation | evocation | Пассивное правило или ресурс | Интеллект к одному броску урона за одно наложение заклинания волшебника школы Воплощения |
| Compendium.dnd5e.classfeatures.Item.IWpe0Y9uAStHGiH1 | empowered-spell | metamagic | Пассивное правило или ресурс | Оплата одного переброса слабых костей при нанесении урона, в том числе для вторичного урона, реакций и в сочетании с другой метамагией |
| Compendium.dnd5e.classfeatures.Item.3jwFt3hSqDswBlOH | superior-defense | monk | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.pAQMJU5R9SGUmzHU | escape-the-horde | hunter | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.a4P4DNMmH8CqSNkC | evasion | rogue | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.laVHAIOKIsUeezWd | evasion | hunter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.7uzJ2JkmsdRGLra3 | evocation-savant | evocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.4IHsIcBhAVDt8QjY | expanded-spell-list | fiend | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.3sYPftQKnbbVnHrh | expertise | rogue | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.aQLg7BWdRnm4Hr9S | expertise | bard | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.tQxlKyAx9sgPrbgj | extended-spell | metamagic | Пассивное правило или ресурс | Удвоенная длительность заклинания от минуты до предела в 24 часа, в том числе для обычных эффектов и длительного накладывания |
| Compendium.dnd5e.classfeatures.Item.XogoBnFWmCAHXppo | extra-attack | general | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.q9g1MLXuLZyxjQMg | extra-attack | fighter | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.lEZKbWaVrSljRa9n | eyes-of-the-rune-keeper | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.ga3dt2zrCn2MHK8R | fast-hands | thief | Частично | Комплект целителя и Противоядие расходуют общие запасы. Ловкость рук и обезвреживание ловушек на карте ещё не разыгрываются |
| Compendium.dnd5e.classfeatures.Item.Kl6zifJ5OmdHlOi2 | fast-movement | barbarian | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.4Vpj9vCOB37GtXk6 | favored-enemy | ranger | Выбор при развитии | Выбор местности и вида врагов хранится на листе |
| Compendium.dnd5e.classfeatures.Item.NlXslw4yAqmKZWtN | feral-instinct | barbarian | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.QBVmY56RMQuh6C8h | feral-senses | ranger | Пассивное правило или ресурс | Дальность, слух и освещение. Обнаружение местоположения отделено от видимости |
| Compendium.dnd5e.classfeatures.Item.9UZ2WjUF2k58CQug | fiendish-resilience | fiend | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.id0gmGvzNZBEdzbx | fiendish-vigor | invocation | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.Ho7dVxBlOYFlfBHk | fighting-style | paladin | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.fbExzwNwEAl2kW9c | fighting-style | fighter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.nJA3ISVmyj3uPRVM | fighting-style | ranger | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.5MwNlVZK7m6VolOH | flurry-of-blows | monk | Действие или реакция | Дополнительные атаки |
| Compendium.dnd5e.classfeatures.Item.3CaP1vFHVR8LgHjx | foe-slayer | ranger | Пассивное правило или ресурс | Бонус Мудрости один раз в свой ход против избранного врага. Сначала к попаданию при достаточном бонусе, иначе к урону |
| Compendium.dnd5e.classfeatures.Item.3VDZGs5Ug3hIE322 | font-of-inspiration | bard | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.LBKChJY5n02Afhnq | font-of-magic | sorcerer | Пассивное правило или ресурс | Общий запас применений для связанных приёмов |
| Compendium.dnd5e.classfeatures.Item.CkbbAckeCtyHXEnL | frenzy | berserker | Действие или реакция | Дополнительные атаки |
| Compendium.dnd5e.classfeatures.Item.65ReXU4ZWqcSs3Cm | gaze-of-two-minds | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.StfmqK1twVfukpa0 | giant-killer | hunter | Пассивное правило или ресурс | Реакция на попадание или промах видимого крупного противника в пределах 5 футов |
| Compendium.dnd5e.classfeatures.Item.Dop1RcU5UdhSVLYS | grappler | feat | Действие или реакция | Боевое правило не реализовано |
| Compendium.dnd5e.classfeatures.Item.3Nc6u9pyStByuJsm | great-weapon-fighting | style | Пассивное правило или ресурс | Кости урона, свойства и число ударов от экипировки |
| Compendium.dnd5e.classfeatures.Item.tNG2qi9zhmXEkecA | heightened-spell | metamagic | Пассивное правило или ресурс | Выбор союзников на ход наложения и одной цели для первого спасброска с помехой. Поддерживается отложенное срабатывание в области. |
| Compendium.dnd5e.classfeatures.Item.r0unvWK0lPsDthDx | hide-in-plain-sight | ranger | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.ANE5gjojvhNEagzz | holy-nimbus | devotion | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.C6sHdDGmCMo0cYHd | horde-breaker | hunter | Пассивное правило или ресурс | Одна дополнительная атака в свой ход по соседу исходной цели с проверкой дальности и расхода боеприпасов |
| Compendium.dnd5e.classfeatures.Item.wrxIW5sDfmGr3u5s | hunters-prey | hunter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.aCUmlnHlUPHS0rdu | hurl-through-hell | fiend | Пассивное правило или ресурс | После попадания цель исчезает до конца следующего хода колдуна, при возвращении урон 10к10 кроме исчадий |
| Compendium.dnd5e.classfeatures.Item.YgLQV1O849wE5TgM | improved-critical | champion | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.FAk41RPCTcvCk6KI | radiant-strikes | paladin | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.653ZHbNcmm7ZGXbw | indomitable | fighter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.Q1exex5ALteprrPo | indomitable-might | barbarian | Пассивное правило или ресурс | Проверки характеристик, владения, замена результата и общие ресурсы умений |
| Compendium.dnd5e.classfeatures.Item.M6VSMzVtKPhh8B0i | intimidating-presence | berserker | Действие или реакция | Состояние и повторные спасброски |
| Compendium.dnd5e.classfeatures.Item.ezWijmCnlnQ9ZRX2 | jack-of-all-trades | bard | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.10b6z2W1txNkrGP7 | monks-focus | monk | Пассивное правило или ресурс | Общий запас применений для связанных приёмов |
| Compendium.dnd5e.classfeatures.Item.7flZKruSSu6dHg6D | empowered-strikes | monk | Пассивное правило или ресурс | Кости урона, свойства и число ударов от экипировки |
| Compendium.dnd5e.classfeatures.Item.3FB25qKxmkmxcxuC | lands-stride | land | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.C5fzaOBc6HxyOWRn | lands-stride | ranger | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.OdrvL3afwLOPeuYZ | lay-on-hands | paladin | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.classfeatures.Item.zUIAzBnyt0NDvVXb | lifedrinker | invocation | Пассивное правило или ресурс | Кости урона, свойства и число ударов от экипировки |
| Compendium.dnd5e.classfeatures.Item.aonJ2YjkqkYB9WYB | magical-secrets | bard | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.ax8M0X0q1GGWM26j | martial-archetype | fighter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.l50hjTxO2r0iecKw | martial-arts | monk | Действие или реакция | Дополнительные атаки |
| Compendium.dnd5e.classfeatures.Item.MhJfdBl1B7PdU4oZ | mask-of-many-faces | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.lxfdjLer3uKjyZqU | master-of-myriad-forms | invocation | Действие или реакция | Смена обличья без ячейки. Выбор и смена варианта, атака, концентрация и дыхание под водой |
| Compendium.dnd5e.classfeatures.Item.9Uh7uTDNZ04oTJsL | metamagic | sorcerer | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.0Jgf8fYY2ExwgQpN | mindless-rage | berserker | Пассивное правило или ресурс | Защита от контроля с учётом действующих аур, ярости и вида существа |
| Compendium.dnd5e.classfeatures.Item.QnRKYXb2bXpnNd2k | minions-of-chaos | invocation | Действие или реакция | Призыв элементаля с расходом ячейки Договора после полного чтения, один раз до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.DjXi0IkCTbJx1gsp | mire-the-mind | invocation | Действие или реакция | Одно применение за ячейку Договора до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.k5DU0mMuYVHejiqz | misty-visions | invocation | Действие или реакция | Безмолвный образ без расхода ячейки с перемещением за действие |
| Compendium.dnd5e.classfeatures.Item.rtpQdX77dYWbDIOH | monastic-tradition | monk | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.7zlTRRXT1vWSBGjX | multiattack | hunter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.slelvrm83v9UAKZU | multiattack-defense | hunter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.zB77V8BcCJvWVxck | mystic-arcanum | warlock | Пассивное правило или ресурс | Системные способы наложения с отдельным запасом применений |
| Compendium.dnd5e.classfeatures.Item.8fbZt2Qh7ZttwIan | deft-explorer | ranger | Выбор при развитии | Выбор местности и вида врагов хранится на листе |
| Compendium.dnd5e.classfeatures.Item.wKdRtFsvGfMKQHLY | natural-recovery | land | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.EuX1kJNIw1F68yus | natures-sanctuary | land | Пассивное правило или ресурс | Спасбросок перед атакой, выбор другой допустимой цели или потеря атаки |
| Compendium.dnd5e.classfeatures.Item.OTvrJSJSUgAwXrWX | natures-ward | land | Пассивное правило или ресурс | Иммунитет к яду и болезням. Защита от испуга и очарования феями и элементалями |
| Compendium.dnd5e.classfeatures.Item.KfnUyjUWAk0bAAus | one-with-shadows | invocation | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.iQxLNydNLlCHNKbp | open-hand-technique | open-hand | Пассивное правило или ресурс | При попадании Шквалом ударов монах выбирает сбивание с ног, отталкивание или запрет реакций |
| Compendium.dnd5e.classfeatures.Item.8zciiglzEOZo7DDN | otherworldly-leap | invocation | Действие или реакция | Прыжок на себя без ячейки с учётом Силы, разбега, места приземления и запаса перемещения |
| Compendium.dnd5e.classfeatures.Item.jTXHaK0vvT5DV3uO | otherworldly-patron | warlock | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.VUtSLeCzFubGXmGx | overchannel | evocation | Пассивное правило или ресурс | Максимум урона заклинания волшебника 1–5 уровня. Повторное применение наносит нарастающий некротический урон заклинателю |
| Compendium.dnd5e.classfeatures.Item.QwgfIpCN8VWfoUtX | pact-boon | warlock | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.x6IJZwr6f0SGral7 | pact-magic | warlock | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.9dSSa68mIPoX2ezA | pact-of-the-blade | warlock | Действие или реакция | Боевое правило не реализовано |
| Compendium.dnd5e.classfeatures.Item.Ic1CSjvbWKudVUv9 | pact-of-the-chain | warlock | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.classfeatures.Item.MYM908WLZ1lVvA1u | pact-of-the-tome | warlock | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.TDglPcxIVEzvVSgK | patient-defense | monk | Действие или реакция | Временное усиление |
| Compendium.dnd5e.classfeatures.Item.pquwueEMweRhiWaq | peerless-skill | lore | Пассивное правило или ресурс | Проверки характеристик, владения, замена результата и общие ресурсы умений |
| Compendium.dnd5e.classfeatures.Item.mQNPg89YIs7g5tG4 | perfect-focus | monk | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.l8tUhZ5Pecm9wz7I | persistent-rage | barbarian | Основное ядро симулятора | Сохраняет Ярость после хода без атак и полученного урона до потери сознания или конца минуты |
| Compendium.dnd5e.classfeatures.Item.evEWCpE5MYgr5RRW | potent-cantrip | evocation | Пассивное правило или ресурс | Половина урона заговора после успешного спасброска без дополнительных эффектов |
| Compendium.dnd5e.classfeatures.Item.jVU4AgqfrFaqgXns | primal-champion | barbarian | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.TH1QAf6YNGSeBVjT | primal-path | barbarian | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.kaHcUGiwi8AtfZIm | primeval-awareness | ranger | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.06NVMYf58Z76O85O | protection | style | Пассивное правило или ресурс | Помеха за реакцию при атаке по соседней цели. Требуются надетый щит и видимый нападающий |
| Compendium.dnd5e.classfeatures.Item.bqWA7t9pDELbNRkp | purity-of-body | monk | Пассивное правило или ресурс | Иммунитет к яду и болезням |
| Compendium.dnd5e.classfeatures.Item.ZHJyYrqMYSLub4RY | purity-of-spirit | devotion | Пассивное правило или ресурс | Защита от контроля с учётом действующих аур, ярости и вида существа |
| Compendium.dnd5e.classfeatures.Item.nViGf6bZ6DQAJhkw | quickened-spell | metamagic | Пассивное правило или ресурс | Вариант за бонусное действие и две единицы чародейства только для заклинаний с наложением за действие |
| Compendium.dnd5e.classfeatures.Item.h1gM8SH3BNRtFevE | quivering-palm | open-hand | Действие или реакция | Особые боевые условия |
| Compendium.dnd5e.classfeatures.Item.VoR0SUrNX5EJVPIO | rage | barbarian | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.1dJHU48yNqn3lcfx | ranger-archetype | ranger | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.SCVjqRdlZ9cvHVSR | reckless-attack | barbarian | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.FqfmbPgxiyrWzhYk | relentless-rage | barbarian | Основное ядро симулятора | Действующее правило симулятора Ребреи |
| Compendium.dnd5e.classfeatures.Item.YN9xm6MCvse4Y60u | reliable-talent | rogue | Пассивное правило или ресурс | Проверки характеристик, владения, замена результата и общие ресурсы умений |
| Compendium.dnd5e.classfeatures.Item.dHu1yzIjD38BvGGd | remarkable-athlete | champion | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.rdBPd6CwqXT64iJM | repelling-blast | invocation | Пассивное правило или ресурс | Отдельный толчок до 10 футов за каждое попадание с проверкой препятствий и угрозы союзникам |
| Compendium.dnd5e.classfeatures.Item.xzD9zlRP6dUxCtCl | retaliation | berserker | Пассивное правило или ресурс | Ответная атака в пределах 5 футов |
| Compendium.dnd5e.classfeatures.Item.80USV8ZFPIahpLd0 | roguish-archetype | rogue | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.olAqNsUTIef9x8xC | sacred-oath | paladin | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.6VBXkjjBgjSpNElh | sculpt-spells | evocation | Пассивное правило или ресурс | Защита до 1 + уровня заклинания видимых союзников от спасбросков Воплощения, в том числе при отложенном взрыве |
| Compendium.dnd5e.classfeatures.Item.Xa2MLUJGCReJ28B7 | sculptor-of-flesh | invocation | Действие или реакция | Превращение один раз до продолжительного отдыха с ячейкой Договора |
| Compendium.dnd5e.classfeatures.Item.FGrbXs6Ku5qxFK5G | second-story-work | thief | Пассивное правило или ресурс | Лазание без доплаты за фут и прибавка Ловкости к прыжкам с разбега |
| Compendium.dnd5e.classfeatures.Item.nTjmWbyHweXuIqwc | second-wind | fighter | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.classfeatures.Item.dTSV0xZMpY5CxkRk | sign-of-ill-omen | invocation | Действие или реакция | Наложение проклятия или Смятение за ячейку Договора один раз до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.nUrZDi6QN1YjwAr6 | signature-spells | wizard | Пассивное правило или ресурс | Системные способы наложения с отдельным запасом применений |
| Compendium.dnd5e.classfeatures.Item.V4pwFxlwHtNeB4w9 | slippery-mind | rogue | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.KQz9bqxVkXjDl8gK | slow-fall | monk | Пассивное правило или ресурс | Реакция при падении уменьшает урон на пятикратный уровень монаха |
| Compendium.dnd5e.classfeatures.Item.DPN2Gfk8yi1Z5wp7 | sneak-attack | rogue | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.he8RpPXwSl2lVSIk | song-of-rest | bard | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.cmRCL9T9UgRYOj1c | sorcerous-origins | sorcerer | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.F2lEKSmOY0NUruzY | sorcerous-restoration | sorcerer | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.JfFfHTeIszx1hNRx | spell-mastery | wizard | Пассивное правило или ресурс | Системные способы наложения с отдельным запасом применений |
| Compendium.dnd5e.classfeatures.Item.gbNo5eVPaqr8IVKL | spellcasting | wizard | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.i6tPm3FNK13Ftc9v | spellcasting | druid | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.ihoQHsmVZlyDbPhX | spellcasting | paladin | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.oygRF3ZjTv2T7z0Y | spellcasting | sorcerer | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.u4NLajXETJhJU31v | spellcasting | bard | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.u6xV3Ki3TXRrD7zg | spellcasting | ranger | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.v4gKwLhAq9vuqza7 | spellcasting | cleric | Выбор при развитии | Список заклинаний и доступные ячейки берутся из подготовленного персонажа |
| Compendium.dnd5e.classfeatures.Item.Xf763cJoDHPPWSGG | stand-against-the-tide | hunter | Пассивное правило или ресурс | После промаха в ближнем бою реакция заставляет врага повторить ту же атаку по своему союзнику |
| Compendium.dnd5e.classfeatures.Item.zbHu0NvHuII8lR7W | steel-will | hunter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.yrSFIGTaQOH2PFRI | step-of-the-wind | monk | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.ZmC31XKS4YNENnoc | self-restoration | monk | Действие или реакция | Снятие состояний |
| Compendium.dnd5e.classfeatures.Item.rQhWDaMHMn7iU4f2 | stroke-of-luck | rogue | Пассивное правило или ресурс | Проверки характеристик, владения, замена результата и общие ресурсы умений |
| Compendium.dnd5e.classfeatures.Item.pvRc6GAu1ok6zihC | stunning-strike | monk | Пассивное правило или ресурс | После попадания в ближнем бою расходуется ци. При провале спасброска Телосложения оглушение длится до конца следующего хода монаха |
| Compendium.dnd5e.classfeatures.Item.fXa0DMhoVLtbBu9l | subtle-spell | metamagic | Пассивное правило или ресурс | Нет вербального и соматического компонентов. Материальный компонент остаётся видимым. Учитываются реакции и звук самого эффекта |
| Compendium.dnd5e.classfeatures.Item.aVKH6TLn1AG9hPSA | superior-critical | champion | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.a0Sq88dgnREcIMfl | superior-hunters-defense | hunter | Выбор при развитии | Выбор при развитии персонажа |
| Compendium.dnd5e.classfeatures.Item.GBYN5rH4nh1ocRlY | superior-inspiration | bard | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.4UOgxzr83vFuUash | supreme-healing | life | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.Ei1Oh4UAA2E30jcD | supreme-sneak | thief | Пассивное правило или ресурс | Преимущество на проверку Скрытности при перемещении не более половины скорости |
| Compendium.dnd5e.classfeatures.Item.ipG5yx1tRNmeJfSH | survivor | champion | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.rhbwDZ9XNTmdkX2u | thief-of-five-fates | invocation | Действие или реакция | Порча за ячейку Договора один раз до продолжительного отдыха |
| Compendium.dnd5e.classfeatures.Item.LhRm1EeUMvp2EWhV | thiefs-reflexes | thief | Основное ядро симулятора | Тактика передвижения, инициатива и действия участника |
| Compendium.dnd5e.classfeatures.Item.ohwfuwnvuoBWlSQr | thieves-cant | rogue | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.pJADgAxxefgcATWr | thirsting-blade | invocation | Пассивное правило или ресурс | Кости урона, свойства и число ударов от экипировки |
| Compendium.dnd5e.classfeatures.Item.cVDEQo0ow1WJT7Wl | timeless-body | druid | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.gDH8PMrKvLHaNmEI | timeless-body | monk | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.XjuGBeB8Y0C3A5D4 | tongue-of-the-sun-and-moon | monk | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.rBDZLatuoolT2FUW | tranquility | open-hand | Пассивное правило или ресурс | Спасбросок перед атакой, выбор другой допустимой цели или потеря атаки |
| Compendium.dnd5e.classfeatures.Item.Qb391hakCfmH4w8p | twinned-spell | metamagic | Пассивное правило или ресурс | Два разных допустимых существа, одна ячейка, цена по фактическому уровню с проверкой нескольких целей и общей концентрацией. |
| Compendium.dnd5e.classfeatures.Item.mHcSjcHJ8oZu3hkb | two-weapon-fighting | style | Пассивное правило или ресурс | Кости урона, свойства и число ударов от экипировки |
| Compendium.dnd5e.classfeatures.Item.UAvV7N7T4zJhxdfI | unarmored-defense | monk | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.SZbsNbaxFFGwBpNK | unarmored-defense-barbarian | barbarian | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.zCeqyQ8uIPNdYJSW | unarmored-movement | monk | Пассивное правило или ресурс | Итоговые характеристики подготовленного персонажа и надбавки к атакам |
| Compendium.dnd5e.classfeatures.Item.7pyZjz5vlUWV01qQ | uncanny-dodge | hunter | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.Mm64SKAHJWYecgXS | uncanny-dodge | rogue | Пассивное правило или ресурс | Срабатывает при проверке, уроне или на границе хода |
| Compendium.dnd5e.classfeatures.Item.NqWyHE7Rpw9lyKWu | use-magic-device | thief | Пассивное правило или ресурс | Обход требований класса к поддерживаемым предметам с сохранением настройки и зарядов. Без заклинательной характеристики применяется модификатор +0 |
| Compendium.dnd5e.classfeatures.Item.DhU2dWCNnX78TstR | natures-veil | ranger | Пассивное правило или ресурс | Попытка спрятаться бонусным действием |
| Compendium.dnd5e.classfeatures.Item.zYIdNAjqRyhS6qWs | visions-of-distant-realms | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.k5M8gsl7MMcdjOjs | voice-of-the-chain-master | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.l7W6JB9yWLLLtQKP | volley | hunter | Действие или реакция | Дополнительные атаки |
| Compendium.dnd5e.classfeatures.Item.1DY8w3CXeD7PHDXF | whirlwind-attack | hunter | Действие или реакция | Дополнительные атаки |
| Compendium.dnd5e.classfeatures.Item.gFjxo01hAN4c9hDG | whispers-of-the-grave | invocation | Вне модели отдельного боя | Отдых, общение, изучение или подготовка вне боя |
| Compendium.dnd5e.classfeatures.Item.Q7mOdk4b1lgjcptF | wholeness-of-body | open-hand | Действие или реакция | Восстановление хитов |
| Compendium.dnd5e.classfeatures.Item.swK0r5TOIxredxWS | wild-shape | druid | Действие или реакция | Замена характеристик |
| Compendium.dnd5e.classfeatures.Item.snsjxGfmzWfZR5Nh | witch-sight | invocation | Пассивное правило или ресурс | Распознаёт истинный облик в пределах 30 футов в линии обзора и влияет на выбор цели |
