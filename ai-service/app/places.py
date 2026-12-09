"""Place guard: stop two look-alike complaints from being merged.

A text embedding sees "Wi-Fi is down in the Block B library" and "...Block C library" as almost
the same sentence. This module pulls out the place details (block, floor, room, gate, lab
department, named places) so that two complaints about DIFFERENT places are never merged.

A conflict only counts when BOTH texts mention that kind of place and the two sets do not overlap.
If one text says nothing about a place, there is no conflict.
Limit: it reads English text only. Hindi and Marathi complaints rely on the embedding alone.
"""
import re

_FLOOR_NUMBERS = {"ground": "0", "first": "1", "1st": "1", "second": "2", "2nd": "2",
                  "third": "3", "3rd": "3", "fourth": "4", "4th": "4"}
_NAMED_PLACES = ["canteen", "cafeteria", "library", "hostel", "auditorium", "parking", "playground", "mess"]

_BLOCK = re.compile(r"\bblock\s+([A-Za-z])\b", re.IGNORECASE)
_FLOOR_WORD = re.compile(r"\b(ground|first|second|third|fourth|1st|2nd|3rd|4th)\s+floor\b", re.IGNORECASE)
_FLOOR_NUM = re.compile(r"\bfloor\s+(?:no\.?\s*|number\s*)?(\d)\b", re.IGNORECASE)
_ROOM_CODE = re.compile(r"\b([A-Za-z])[\s-]?(\d{3})\b")
_ROOM_NUM = re.compile(r"\broom\s+(?:no\.?\s*|number\s*)?(\d{2,4})\b", re.IGNORECASE)
_GATE = re.compile(r"\bgate\s+(?:no\.?\s*|number\s*)?(\d)\b", re.IGNORECASE)
_DEPT = re.compile(r"\b(CSE|IT|ENTC)\b(?=\s+(?:lab|labs|department|dept|building))")  # case sensitive on purpose


def extract_places(text: str) -> dict[str, set[str]]:
    floors = {_FLOOR_NUMBERS[m.group(1).lower()] for m in _FLOOR_WORD.finditer(text)}
    floors |= {m.group(1) for m in _FLOOR_NUM.finditer(text)}
    rooms = {f"{m.group(1).lower()}{m.group(2)}" for m in _ROOM_CODE.finditer(text)}
    rooms |= {m.group(1) for m in _ROOM_NUM.finditer(text)}
    lowered = text.lower()
    return {
        "block": {m.group(1).lower() for m in _BLOCK.finditer(text)},
        "floor": floors,
        "room": rooms,
        "gate": {m.group(1) for m in _GATE.finditer(text)},
        "department": {m.group(1) for m in _DEPT.finditer(text)},
        "named_place": {p for p in _NAMED_PLACES if re.search(rf"\b{p}\b", lowered)},
    }


def place_conflicts(text_a: str, text_b: str) -> list[str]:
    """Kinds of place on which the two texts disagree (empty list = no conflict)."""
    a, b = extract_places(text_a), extract_places(text_b)
    return [kind for kind in a if a[kind] and b[kind] and a[kind].isdisjoint(b[kind])]
