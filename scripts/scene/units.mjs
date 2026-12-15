// The simulation and SRD tables use feet. Snapshot data has already been converted.
export function feetPerUnit(units, warnings) {
    switch (String(units??"ft").toLowerCase().trim().replaceAll(".", "")) {
        case "ft": case "feet": case "foot": case "ф": case "фт": case "фут": case "фута": case "футы": case "футов": return 1
        case "m": case "метр": case "метров": case "м": case "meters": case "metres": return 1 / 0.3048
        case "km": case "км": return 1000 / 0.3048
        case "mi": case "miles": case "миль": return 5280
        case "yd": case "yards": return 3
        default:
            warnings?.add("Единица расстояния «" + (units || "—") + "» неизвестна. Расчёт в футах.")
            return 1
    }
}
