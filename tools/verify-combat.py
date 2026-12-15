"""Run the local release checks sequentially. Never opens a world or live DB."""
from combat_limits import limit_windows, node_run
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CORE = Path("../../../Foundry Virtual Tabletop/resources/app/package.json")
SUMMARY = ROOT / "docs/combat-readiness.md"
DETAILS = SUMMARY.with_suffix(".json")


def invalidate():
    SUMMARY.write_text("# Проверка не завершена\n", "utf8")
    DETAILS.write_text('{"incomplete":true}\n', "utf8")


def load(path):
    return json.loads(Path(path).read_text("utf-8-sig"))


def foundry_version():
    if not CORE.is_file():
        return None
    release = load(CORE).get("release", {})
    if not release.get("generation") or not release.get("build"):
        return None
    return f'{release["generation"]}.{release["build"]}'


def fingerprint():
    digest = hashlib.sha256()
    paths = [Path(p) for p in ("module.json", "package.json", "../rebreya-main/module.json",
                               "../../systems/dnd5e/system.json", "docs/srd-2014-coverage.md")]
    if CORE.is_file():
        paths.append(CORE)
    paths.append(Path("../../systems/dnd5e/dnd5e.mjs"))
    for folder in ("scripts", "tests", "tools", "styles", "lang", "templates",
                   "../rebreya-main/scripts", "../rebreya-main/templates", "../rebreya-main/lang"):
        paths.extend(p for p in Path(folder).rglob("*") if p.suffix in {".mjs", ".js", ".json", ".py", ".css", ".hbs"})
    for path in sorted(paths):
        digest.update(path.as_posix().encode() + b"\0" + hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def run_tests():
    files = sorted(str(p) for p in Path("tests").rglob("*.test.mjs"))
    if not files:
        raise RuntimeError("No tests found")
    result = node_run(["--test", "--test-concurrency=1", "--test-reporter=tap", *files],
                      capture_output=True, encoding="utf8", errors="replace")
    counts = dict(re.findall(r"^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", result.stdout, re.M))
    if len(counts) != 6 or (result.returncode and not int(counts.get("fail", 0))):
        raise RuntimeError((result.stderr or result.stdout)[-800:])
    return {**{name: int(counts[key]) for name, key in zip(
        ("total", "passed", "failed", "cancelled", "skipped", "todo"),
        ("tests", "pass", "fail", "cancelled", "skipped", "todo"))},
        "failures": re.findall(r"^not ok .+$", result.stdout, re.M)}


def list_pending(lines, documents):
    labels = {"spell": "Заклинания", "feat": "Умения и черты", "weapon": "Оружие",
              "equipment": "Снаряжение", "consumable": "Расходуемые предметы",
              "container": "Контейнеры", "loot": "Ценности"}
    grouped = {}
    for doc in documents:
        grouped.setdefault(doc.get("type"), []).append(doc)
    for kind, rows in sorted(grouped.items(), key=lambda pair: -len(pair[1])):
        lines += ["", f'### {labels.get(kind, kind or "Прочее")} — {len(rows)}', ""]
        seen, repeated = set(), set()
        for doc in rows:
            key = doc["key"]
            if key in seen:
                repeated.add(key)
            seen.add(key)
        names = sorted(doc["uuid"] if doc["key"] in repeated else doc["key"] for doc in rows)
        for start in range(0, len(names), 6):
            lines.append("- " + ", ".join(f'`{key}`' for key in names[start:start + 6]))


def list_bestiary(lines, title, pending):
    if not pending:
        return
    lines += ["", title, ""]
    by_owner = {}
    for row in pending:
        by_owner.setdefault((row["name"], row["owner"]), []).append(row)
    for (name, owner), rows in sorted(by_owner.items()):
        keys = ", ".join(f'`{a["key"]}`' for a in sorted(rows, key=lambda r: (r["key"], r["uuid"])))
        lines.append(f'- **{name}** (`{owner.rsplit(".", 1)[-1]}`) — {keys}')


def render(r):
    def share(key):
        p = r["progress"][key]
        pct = "нет данных" if p["percent"] is None else f'{p["percent"]}%'.replace(".", ",")
        return f'{p["count"]}/{p["total"]} ({pct})'

    p = r["progress"]
    outside = p["outside"]
    remaining = len(p["pendingRules"])
    inventory = p["inventory"]
    combined = (f'По трём спискам учтено **{share("inventory")}**. Осталось на разбор **{inventory["total"] - inventory["count"]}**.'
                if inventory["percent"] is not None else "Суммарная доля недоступна из-за расхождения в описи.")
    npc = (f'Активные карточки без заклинаний у {p["bestiaryActors"]} существ — **{share("bestiaryCards")}**. '
           f'Напрямую распознаны {p["bestiaryDirect"]}, через другие механики — {p["bestiaryIndirect"]}. '
           f'На разборе {len(p["pendingBestiary"])} карточек у {p["bestiaryOwners"]} существ, '
           f'разных идентификаторов — {p["bestiaryKeys"]}.'
           if p["bestiaryActors"] else "Опись бестиария не подтверждена.")
    uses = p["presets"]["total"] - p["presets"]["count"]
    tests = r["tests"]
    heroes = r["heroes"]
    failed = [h for h in heroes if h["issues"]]
    casts = [(i, a) for i in r["items"] for a in i["casts"]]
    reasons = {"unknown":"нет UUID в каталоге", "excluded":"решение мастера", "noncombat":"вне боя",
               "object":"только свободные предметы", "destination":"нужно место на другом плане",
               "random":"случайный результат", "unhandled":"нет обработчика"}
    pending = [a for _,a in casts if not a["imported"] and not a.get("reviewed")]
    reviewed = [(i, a) for i, a in casts if not a["imported"] and a.get("reviewed")]
    status = "НЕ ГОТОВО" if r["blockers"] else "ГОТОВО"
    lines = ["# Готовность симулятора — " + status, "",
             f'Foundry {r.get("foundry") or "не определена"} · Gen {r["gen"]} · Main {r["main"]} · dnd5e {r["system"]} · файлы на диске',
             "", f'Проверка {r["checked"]} · отпечаток `{r["fingerprint"]}`', "",
             "Обновление через `npm run verify:combat`. [Критерии](superpowers/specs/2026-12-12-combat-readiness.md) · "
             "[Очередь по UUID и результаты боёв](combat-readiness.json) · [Описание правил](srd-2014-coverage.md)", "",
             "## Остаток автоматизации", "",
             combined + " В эту долю входят боевые правила с полной реализацией по каталогу, предметы хотя бы с одним "
             "проверенным свойством и активные карточки монстров с маршрутом исполнения. "
             "Готовность к игре дополнительно зависит от поведения ИИ, полноты эффектов и проверки в мире.", "",
             f'- Правил с ограничениями или без реализации — **{remaining} из {p["combat"]["total"]}**. '
             f'Заклинания — {p["spells"]["total"] - p["spells"]["count"]}, умения — {p["features"]["total"] - p["features"]["count"]}.',
             f'- В готовых сборках требуют проверки {len(p["presetPartial"])} разных правил. '
             f'С повторами по классам и уровням — {uses} из {p["presets"]["total"]}.',
             f'- Магических предметов без подтверждённого эффекта — **{len(p["pendingItems"])} из {p["magicItems"]["total"]}**. '
             f'Пропущено записей в описи — {p["missingItems"]}, повторов — {p["duplicateItems"]}. '
             'Одно проверенное свойство не гарантирует работу всей карточки.',
             "- " + npc,
             "", "В конце отчёта перечислены идентификаторы. Одна механика может относиться сразу к нескольким записям. "
             "Пассивные свойства монстров в долю не входят. Призванные существа учтены в бестиарии один раз.", "",
             "## Реализация боевых правил по каталогу", "",
             f'- Всего без отметок о неполной реализации — **{share("combat")}**.',
             f'- Заклинания — {share("spells")}. Умения — {share("features")}.',
             f'- За рамками этого расчёта остаются выборы при развитии ({outside["choice"]}), '
             f'внебоевые эффекты ({outside["noncombat"]}) и согласованные исключения ({outside["excluded"]}).',
             "", "Доля в каталоге не измеряет точность правил за игровым столом. Для готовности требуются все проверки ниже.", "",
             "## Что мешает готовности", ""]
    lines.extend("- " + x for x in r["blockers"] + tests["failures"] + r["drift"])
    if not r["blockers"]:
        lines.append("Все критерии выполнены.")
    for h in failed:
        lines.append(f'- {h["id"]} {h["level"]} — ' + ", ".join(h["issues"]))
    for run in r["monsterChecks"]:
        if run["issues"]:
            lines.append(f'- {run["id"]} — ' + ", ".join(run["issues"]))
    for spell in r["spellChecks"]:
        if spell["issues"]:
            lines.append(f'- {spell["key"]} — ' + ", ".join(spell["issues"]))
    for trial in r["featureChecks"]:
        if trial["issues"]:
            lines.append(f'- {trial["key"]} ({trial.get("classId","?")}) — ' + ", ".join(trial["issues"]))
    for trial in r.get("raceChoices", []):
        if trial["issues"]:
            lines.append(f'- {trial["id"]} · {trial["key"]} · ур. {trial["level"]} — ' + ", ".join(trial["issues"]))
    for trial in r["raceChecks"] + r.get("itemChecks", []):
        if trial["issues"]:
            lines.append(f'- {trial["key"]} — ' + ", ".join(trial["issues"]))
    for trial in r["castChecks"]:
        if trial["issues"]:
            lines.append(f'- {trial["item"]} · {trial["key"]} — ' + ", ".join(trial["issues"]))
    lines += ["", "## Расы, черты и магические предметы SRD 2014", "",
              f'- Расы в стартовых сборках — {share("raceBuilds")}. Проверены выдача, размер, скорость и тёмное зрение. '
              'Каждый шаблон по умолчанию сохраняет свою расу.',
              f'- Выбор расы для каждого класса — {share("raceChoices")}. Отдельно проверены сборки на 1-м и 20-м уровнях. '
              'Проверяется создание и импорт, без боевого прогона каждой замены.',
              f'- Опознаны расовые свойства — {share("racialImports")}. Проверено срабатывание в бою или рост хитов — '
              f'{share("racialRuns")}. Вне боя остаются {r["progress"]["racialNoncombat"]}.',
              f'- Опциональные черты в этом паке входят в число умений выше. Реализация без пометок — {share("optionalFeats")}. '
              f'Есть подтверждённое срабатывание — {share("optionalRuns")}.',
              f'- Отдельные испытания свойств предметов без Cast — {share("itemProperties")}. '
              'Проверяются условия ношения, расход, действующие бонусы и сохранность исходной карточки.',
              f'- Магические предметы с хотя бы одним проверенным свойством или заклинанием — {share("magicItems")}. '
              'Разные варианты предмета считаются по UUID, несколько действий одной вещи учитываются один раз.',
              "", "Эти показатели отражают проверенные сценарии, а не все возможные эффекты. "
              "Складывать доли разных групп нельзя. КД доспехов, пассивные бонусы и сопротивления проверяются "
              "на исходных карточках и модели рассчитанных данных Actor. Проверка в игровом мире учитывается отдельно.",
              "", "## Призывы SRD 2014", "",
              f'- Сравнение боевых данных копий с исходными NPC — {share("summonCopies")}. '
              f'Ход под управлением ИИ с проверкой приказа, расхода и удаления — {share("summonTurns")}.',
              f'- Из исходных карточек действий без заклинаний распознано {share("summonCards")}. '
              f'Боевые заклинания существ — {share("summonSpells")}. '
              f'Отдельно учтено внебоевых заклинаний — {r["progress"]["summonOutside"]}.',
              f'- В контрольном ходе нанесли урон {r["progress"]["summonDamage"]["count"]}, '
              f'наложили эффект без урона {r["progress"]["summonUtility"]["count"]}. '
              f'Уклонение существ без боевых действий — {share("summonDefence")}.',
              'Проверка ставит по одной копии рядом с противником в подходящей среде. '
              'Успешный ход подтверждает выбранное действие. Остальные действия этого существа требуют собственных проверок.',
              'Карточки без исполнения — ' + (", ".join(row["key"] + "/" + item["key"]
                  for row in r["summonChecks"] for item in row["cards"] if not item["mapped"] and item["type"]!="outside") or "нет") + ".",
              "", "## Бестиарий SRD 2014", "",
              "- " + npc,
              f'- Распознаны карточки боевых заклинаний NPC — {share("bestiarySpells")}. '
              f'Отдельно вне боя — {p["bestiaryOutside"]}, исключены — {p["bestiaryExcluded"]}. '
              "Эти копии заклинаний не прибавляются к общему числу правил.",
              "- Одна карточка учитывается один раз у каждого владельца. Достаточно одного исполнимого действия. "
              "Полнота многочастных атак и выбор тактики требуют отдельных проверок.",
              "", "## Автоматические проверки", "",
              f'- Тесты — {tests["passed"]}/{tests["total"]}, пропущено {tests["skipped"]}, отменено {tests["cancelled"]}, отложено {tests["todo"]}.',
              f'- Сборки — {share("heroes")}. На каждом уровне один бой с повтором. Используется модель Actor на копиях паков.',
              f'- С монстрами SRD 2014 — {share("monsterDuels")} дуэлей на уровнях 1, 5, 11 и 20, '
              f'{share("monsterGroups")} боёв 4 на 4 в тёмном зале с освещением и закрытой дверью.',
              f'- В выборке {len({i for run in r["monsterChecks"] for i in run.get("actorIds",[])})} разных записей NPC. '
              f'В {sum(row.get("monsterActions",0)>0 for row in r["monsterChecks"])} боях противник совершил действие. '
              'Проверяются повторы, расходы и неизменность источника. Это отдельная проверка на исходных данных паков '
              'без подготовки производных полей игровым клиентом.',
              f'- Сверены расходы у {sum(h.get("costVerified") is True for h in heroes)}/240 героев. '
              f'ИИ применил {sum(len(h.get("choices", [])) for h in heroes)} действий и реакций с регистрацией оплаты.',
              f'- Запуск боевых заклинаний — {share("spellRuns")}. Для каждого проверены источник, срабатывание, изменение боя и расход ячейки.',
              f'- Испытания умений — {share("featureRuns")}. Для каждого документа нужен проверяемый результат на герое соответствующего класса.',
              f'- Применение распознанных Cast — {share("castRuns")}. Проверены эффект, ячейки и списание базовой цены. '
              f'Усиленное применение — {sum(bool(c.get("scaling", {}).get("verified")) for c in r["castChecks"])}/'
              f'{sum(bool(a.get("scalable")) for _,a in casts)}. '
              'Все действия испытываются на копиях, включая условные и случайные результаты.',
              f'- Распознаны Cast — {share("casts")}. Хотя бы одно распознано у '
              f'{len(set(i["uuid"] for i,a in casts if a["imported"]))}/{len(set(i["uuid"] for i,_ in casts))} предметов.',
              f'- Из них прямой выбор — {sum(a["category"]=="imported" for _,a in casts)}, после победы над элементалем — '
              f'{sum(a["category"]=="conditional" for _,a in casts)}, случайные исходы d100 — {sum(a["category"]=="rolled" for _,a in casts)}.',
              f'- Рассмотрены отдельно — {len(reviewed)}. Вне боя — {sum(a["reviewOutcome"]=="noncombat" for _,a in reviewed)}, '
              f'по решению мастера — {sum(a["reviewOutcome"]=="excluded" for _,a in reviewed)}.',
              '- На проверке — ' + ', '.join(f'{label} ({sum(a["category"]==key for a in pending)})' for key,label in reasons.items()),
              f'- Отдельно распознаны лечебные расходники — {sum(bool(i.get("healing")) for i in r["items"])}.',
              "", "## Выбор ИИ в первом контрольном ходу", "",
              f'- Заклинания — {share("spellDecisions")}.',
              f'- Умения — {share("featureDecisions")}.',
              f'- Применение предметов — {share("castDecisions")}.',
              f'- Заклинания в сборке доступного класса с первого подходящего уровня — {share("spellSituations")}.',
              f'- Умения при подготовленных условиях с полным набором действий — {share("featureSituations")}.',
              f'- Предметы со штатными заклинаниями и способностями носителя — {share("castSituations")}.',
              "", "Считаются только действия и бонусные действия с отдельным испытанием выбора. "
              "У ИИ сохраняются альтернативы. Для защитного умения или узкоспециализированного заклинания подходящего повода может не быть. "
              "Эта частота выбора не является оценкой полноты правил.",
              "", "Для запуска отдельно взятого заклинания используется тестовый заклинатель 20-го уровня с подготовленными целями и местностью. "
              "Умения проверяются на сборках 20-го уровня, а первый порог критического попадания воина — на 14-м, до его замены. "
              "Эти сценарии не охватывают все исходы, тактику ИИ и развитие по уровням. На тестовой копии ожерелья задано по одной бусине каждого типа. "
              "У палочки чудес ИИ выбирает только цель. Результат определяет таблица d100.",
              "", "| Класс | Проверено | Победы героя | Победы стража | Проблемные уровни |",
              "|---|---:|---:|---:|---|"]
    for row in p["heroClasses"]:
        bad = ", ".join(map(str, row["missing"])) or "—"
        lines.append(f'| {row["id"]} | {row["count"]}/20 | {row["party"]} | {row["enemy"]} | {bad} |')
    lines += ["", "## Что доступно готовым персонажам", "",
              f'В {p["presetCount"]} сборках с перечнем источников доля боевых правил без известных ограничений составляет {share("presets")}. '
              "До импорта в симулятор из Actor берутся умения и доступные заклинания. "
              "Повтор одного UUID учитывается один раз на сборку. Расхождение при импорте блокирует подтверждение сборки. "
              "Частота действий в бою и полнота всего каталога считаются отдельно."]
    if p["presetPartial"]:
        lines += ["", "| Правило с ограничениями | Сборок | Классы |", "|---|---:|---|"]
        for item in p["presetPartial"]:
            lines.append(f'| {item["key"]} | {item["builds"]} | {", ".join(item["classes"])} |')
    lines += ["", "## Применение заклинаний из предметов", "",
              f'Без подтверждённого разбора осталось {len(pending)} применений.']
    for item in r["items"]:
        missing = [a for a in item["casts"] if not a["imported"] and not a.get("reviewed")]
        if missing:
            details = ', '.join(f'{a.get("spellKey",a["id"])} ({reasons[a["category"]]})' for a in missing)
            lines.append(f'- {item["name"]} — {len(missing)} из {len(item["casts"])}. {details}')
    if reviewed:
        lines += ["", "### Разобраны без автоматизации", ""]
        for item, a in reviewed:
            lines.append(f'- {item["name"]} (`{item["uuid"]}/{a["id"]}`) — '
                         f'{a["spellKey"]}, {reasons[a["reviewOutcome"]]}.')
    if remaining:
        lines += ["", "## Боевые правила с ограничениями или без реализации"]
        list_pending(lines, p["pendingRules"])
    if p["pendingItems"]:
        lines += ["", "## Магические предметы без подтверждённого эффекта", "",
                  "Типы соответствуют документам в паке Foundry. Здесь есть и внебоевые предметы."]
        list_pending(lines, p["pendingItems"])
    list_bestiary(lines, "## Активные карточки монстров для разбора", p["pendingBestiary"])
    list_bestiary(lines, "## Карточки заклинаний монстров для разбора", p["pendingNpcSpells"])
    return "\n".join(lines) + "\n"


def main():
    os.chdir(ROOT)
    diagnostic = sys.argv[1:] == ["--check-limits"]
    if sys.argv[1:] and not diagnostic:
        raise ValueError("Unknown arguments")
    check_memory = limit_windows() if os.name == "nt" else lambda: None
    if diagnostic:
        if os.name != "nt":
            raise RuntimeError("Проверка Job Object доступна только на Windows")
        return 0
    for key in ("UV_THREADPOOL_SIZE", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
        os.environ[key] = "1"
    check_memory()
    invalidate()
    with tempfile.TemporaryDirectory(dir=SUMMARY.parent) as directory:
        src, dst = Path(directory)/"in.json", Path(directory)/"out.json"
        data = dict(checked=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    foundry=foundry_version(), gen=load("module.json")["version"], main=load("../rebreya-main/module.json")["version"],
                    system=load("../../systems/dnd5e/system.json")["version"], codeHash=fingerprint(), tests=run_tests())
        print("Тесты", data["tests"]["passed"], "/", data["tests"]["total"], flush=True)
        src.write_text(json.dumps(data), "utf8")
        check_memory()
        node_run(["tools/combat-matrix.mjs", src, dst], check=True)
        if data["codeHash"] != fingerprint():
            raise RuntimeError("Files changed during verification")
        report = load(dst)
        summary = Path(directory)/"summary.md"
        summary.write_text(render(report), "utf8")
        dst.replace(DETAILS)
        summary.replace(SUMMARY)
        return int(bool(report["blockers"]))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("Проверка не завершена:", error, file=sys.stderr)
        sys.exit(2)
