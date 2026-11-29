from __future__ import annotations

LANGUAGES = ("en", "uk", "hu", "de")
DEFAULT_LANG = "en"

STEP_TEXTS = {
    "en": {
        "security": "Go through security",
        "passport": "Go through passport control",
        "elevator": "Take the lift",
        "escalator": "Take the escalator",
        "stairs": "Take the stairs",
        "elevator_to": "Take the lift to level {floor}",
        "escalator_to": "Take the escalator to level {floor}",
        "stairs_to": "Take the stairs to level {floor}",
        "go_to_level": "Go to level {floor}",
        "walk_towards": "Walk towards {label}",
        "arrived": "You have arrived",
        "exit": "Exit the terminal here",
    },
    "uk": {
        "security": "Пройдіть контроль безпеки",
        "passport": "Пройдіть паспортний контроль",
        "elevator": "Скористайтеся ліфтом",
        "escalator": "Скористайтеся ескалатором",
        "stairs": "Скористайтеся сходами",
        "elevator_to": "Ліфтом на рівень {floor}",
        "escalator_to": "Ескалатором на рівень {floor}",
        "stairs_to": "Сходами на рівень {floor}",
        "go_to_level": "Перейдіть на рівень {floor}",
        "walk_towards": "Ідіть у напрямку: {label}",
        "arrived": "Ви на місці",
        "exit": "Тут вихід з терміналу",
    },
    "hu": {
        "security": "Haladjon át a biztonsági ellenőrzésen",
        "passport": "Haladjon át az útlevél-ellenőrzésen",
        "elevator": "Használja a liftet",
        "escalator": "Használja a mozgólépcsőt",
        "stairs": "Használja a lépcsőt",
        "elevator_to": "Lifttel a(z) {floor}. szintre",
        "escalator_to": "Mozgólépcsővel a(z) {floor}. szintre",
        "stairs_to": "Lépcsőn a(z) {floor}. szintre",
        "go_to_level": "Menjen a(z) {floor}. szintre",
        "walk_towards": "Haladjon tovább: {label}",
        "arrived": "Megérkezett",
        "exit": "Itt hagyja el a terminált",
    },
    "de": {
        "security": "Gehen Sie durch die Sicherheitskontrolle",
        "passport": "Gehen Sie durch die Passkontrolle",
        "elevator": "Nehmen Sie den Aufzug",
        "escalator": "Nehmen Sie die Rolltreppe",
        "stairs": "Nehmen Sie die Treppe",
        "elevator_to": "Mit dem Aufzug zu Ebene {floor}",
        "escalator_to": "Mit der Rolltreppe zu Ebene {floor}",
        "stairs_to": "Über die Treppe zu Ebene {floor}",
        "go_to_level": "Gehen Sie zu Ebene {floor}",
        "walk_towards": "Gehen Sie in Richtung {label}",
        "arrived": "Sie sind angekommen",
        "exit": "Hier verlassen Sie das Terminal",
    },
}

ENGLISH_WORDS = {
    "1-indulási szint": "Departures level 1",
    "0-érkezési szint": "Arrivals level 0",
    "galéria szint": "gallery level",
    "Kilátó terasz": "Viewing terrace",
    "Indulás": "Departures",
    "Érkezés": "Arrivals",
    "móló": "pier",
}


def clean_lang(lang: str | None) -> str:
    if lang in LANGUAGES:
        return lang
    return DEFAULT_LANG


def step(lang: str, key: str, **params) -> str:
    text = STEP_TEXTS[clean_lang(lang)][key]
    return text.format(**params)


def label(name: str, english_names: dict[str, str], lang: str) -> str:
    if clean_lang(lang) == "hu":
        return name
    if name in english_names:
        return english_names[name]
    for hungarian, english in ENGLISH_WORDS.items():
        name = name.replace(hungarian, english)
    return name
