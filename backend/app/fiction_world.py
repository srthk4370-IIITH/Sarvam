"""The fiction "world layer": three focused sarvam-105b passes per chapter (people, world, era), kept in the fiction sidecar.

Each pass runs lazily, only when a feature needs it. Feeds the relationship web (F10, RD1) and its weather (RD2), the lore codex (FS1), the
places/factions map and journey line (FS2), farewell cards (T6), old words (C1), customs (C2, C5),
money and measures (C3) and the clues the book plants (M4).

Spoiler wall: a chapter is only extracted once the reader has reached it, the model only sees
that chapter (plus names already met), and every item is placed at the position of its evidence
quote in the real text. Views drop anything after the reader's position. Items whose evidence
can't be found in the text are dropped, so nothing invented is shown.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor

from app import fiction_core as fc
from app import graph
from app import reader_model
from app.sarvam import client as sarvam

VERSION = 4

_HEAD = """You make a reader's notes for ONE chapter of a novel, for visual maps in a reading app.
Use ONLY this chapter's text and the list of people already met. Never use outside knowledge of the book, never mention later events.
Every "evidence" must be words copied EXACTLY from the chapter (5-15 words), showing the item.
Return JSON with ALL of these keys (use [] when there is nothing):
"""

PARTS = {
    "people": _HEAD + """"relations": [{"a": name, "b": name, "kind": "family"|"romance"|"friendship"|"rivalry"|"acquaintance"|"work"|"other",
  "label": short phrase for the bond at that moment (e.g. "mother and daughter", "he slighted her at the ball"),
  "weather": "sun"|"cloud"|"storm" (warm or good / uneasy or unclear / hostile or in conflict, at that moment), "evidence": str}]
  the 6-10 most important pairs who interact or whose bond is stated here; use names exactly as in the people list when possible
"departures": [{"name": str, "how": what the chapter says happens (leaves for London, dies, sails away), "last_words": their last spoken line in this chapter copied exactly or "", "evidence": str}]
  people who leave the story or its main setting in this chapter (often none)""",
    "world": _HEAD + """"places": [{"name": str, "kind": "house"|"town"|"city"|"region"|"building"|"natural"|"other", "description": what this chapter says about it (1 short sentence), "near": [other place names this chapter connects it with], "evidence": str}]
  only places with a proper name (capitalised, e.g. "Netherfield", "Meryton", "London"); never rooms, events, times, people or groups; at most 8
"factions": [{"name": str, "description": str (from this chapter), "members": [names], "evidence": str}]
  named groups: families ("the Bennets"), households, regiments, orders, guilds, armies, sides; never friendships or ideas; at most 4
"moves": [{"who": one person's name, "from": named place or "", "to": named place, "evidence": str}]  people travelling between named places in this chapter, in order; at most 8
"terms": [{"term": str, "kind": "invented"|"title"|"institution"|"object"|"other", "explained_here": bool, "meaning": how THIS chapter explains it ("" if not explained), "evidence": str}]  world-specific words a reader may not know (invented words, titles, institutions); at most 8
"clues": [{"text": a concrete detail that might matter later (an object, a lie, an odd behaviour, a letter), "evidence": str}]  at most 5""",
    "era": _HEAD + """"old_words": [{"word": str, "meaning": modern meaning in 3-8 words, "evidence": str}]
  words a modern Indian reader may stumble on: archaic or rare words ("chaise", "countenance", "entail", "amiable") or everyday words used in an old sense ("establishment" meaning a marriage, "condescension" meaning kindness to inferiors); never ordinary modern words; 4-10 of them
"money": [{"phrase": exact words, e.g. "four or five thousand a year", "kind": "money"|"distance"|"weight"|"measure"}]  every amount of money, distance or measure, at most 6
"customs": [{"custom": short name (e.g. "calling on new neighbours"), "evidence": str}]  social customs or manners of the time shown here, 1-5""",
}
PART_KEYS = {"people": ["relations", "departures"], "world": ["places", "factions", "moves", "terms", "clues"],
             "era": ["old_words", "money", "customs"]}

KINDS = {"family", "romance", "friendship", "rivalry", "acquaintance", "work", "other"}
WEATHER = {"sun", "cloud", "storm"}


COMMON = set("""about after again almost already always another around because before being below between beyond could every
first great house large later little might never other place quite right shall since small still their there these thing think
those though three through under until where which while whole would young begin began begun more part young woman women heard
house conceal conceals concealed manner people perhaps really rather seems seemed should something sometimes surely without""".split())


def _proper(name: str) -> bool:
    """A proper place name: starts with a capital and isn't a time, an event or a pronoun phrase."""
    name = (name or "").strip()
    if not name or not name[0].isupper() or name.lower().startswith(("the ", "a ", "an ", "his ", "her ", "their ")):
        return False
    return name.lower() not in {"michaelmas", "christmas", "easter", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}


def _list(data: dict, key: str) -> list[dict]:
    return [x for x in (data.get(key) or []) if isinstance(x, dict)]


def _extract_chapter(book_id: str, b: dict, ch: dict, part: str) -> dict:
    """Run one part's prompt on one chapter and ground every item in the text. Returns {chapter, part, <keys>}."""
    people = fc.people_at(book_id, max(ch["end"] - 1, ch["start"]), build=False)
    names = ", ".join(p["name"] for p in people) or "(none yet)"
    user = f"People already met: {names}\n\nChapter title: {ch['title']}\n\nChapter text:\n{fc.chapter_text(ch)}"
    data = sarvam.chat_json(PARTS[part], user, max_tokens=10000)
    end_pos = max(ch["end"] - 1, ch["start"])

    def at(item: dict, names_: list[str] | None = None) -> int | None:
        return fc.locate(ch, item.get("evidence"), names_)

    rec: dict = {"chapter": ch["index"], "v": VERSION, "relations": [], "places": [], "factions": [], "moves": [],
                 "terms": [], "old_words": [], "money": [], "customs": [], "departures": [], "clues": []}
    for r in _list(data, "relations"):
        a, b_ = fc.canonical(r.get("a", ""), people) or (r.get("a") or "").strip(), fc.canonical(r.get("b", ""), people) or (r.get("b") or "").strip()
        if not a or not b_ or a.lower() == b_.lower():
            continue
        pos = at(r, [a, b_])
        if pos is None:
            continue
        rec["relations"].append({"a": a, "b": b_, "kind": r.get("kind") if r.get("kind") in KINDS else "other",
                                 "label": str(r.get("label") or "")[:80], "weather": r.get("weather") if r.get("weather") in WEATHER else "cloud",
                                 "pos": pos, "evidence": r.get("evidence", "")})
    for p in _list(data, "places"):
        name = (p.get("name") or "").strip()
        if not _proper(name) or not fc.verbatim(ch, name):
            continue
        pos = at(p, [name]) if name else None
        if pos is None:
            continue
        near = [str(n).strip() for n in (p.get("near") or []) if isinstance(n, str) and n.strip()]
        rec["places"].append({"name": name, "kind": p.get("kind") or "other", "description": str(p.get("description") or "")[:200],
                              "near": near[:6], "pos": pos})
    for f in _list(data, "factions"):
        name = (f.get("name") or "").strip()
        pos = at(f, [name]) if name else None
        if pos is None:
            continue
        members = [fc.canonical(m, people) or m for m in (f.get("members") or []) if isinstance(m, str)]
        rec["factions"].append({"name": name, "description": str(f.get("description") or "")[:200], "members": members[:12], "pos": pos})
    for m in _list(data, "moves"):
        who = fc.canonical(m.get("who", ""), people) or (m.get("who") or "").strip()
        to = (m.get("to") or "").strip()
        if not _proper(to) or not fc.verbatim(ch, to) or (m.get("from") and not (_proper(m["from"]) and fc.verbatim(ch, m["from"]))):
            continue
        pos = at(m)
        if not who or not to or pos is None:
            continue
        rec["moves"].append({"who": who, "from": (m.get("from") or "").strip(), "to": to, "pos": pos})
    for t in _list(data, "terms"):
        term = (t.get("term") or "").strip()
        if not term:
            continue
        first = fc.locate(ch, term, [term])
        if first is None:
            continue
        explained = bool(t.get("explained_here")) and bool((t.get("meaning") or "").strip())
        ex_pos = at(t) if explained else None
        rec["terms"].append({"term": term, "kind": t.get("kind") or "other", "first_pos": first,
                             "explained_pos": max(ex_pos, first) if ex_pos is not None else None,
                             "meaning": str(t.get("meaning") or "").strip() if explained and ex_pos is not None else ""})
    for w in _list(data, "old_words"):
        word = (w.get("word") or "").strip()
        if len(word) < 5 or word.lower() in COMMON:
            continue
        pos = fc.locate(ch, w.get("evidence"), [word]) if word else None
        if pos is None or not fc.verbatim(ch, word):
            continue
        rec["old_words"].append({"word": word, "meaning": str(w.get("meaning") or "")[:120], "pos": pos})
    for mo in _list(data, "money"):
        phrase = (mo.get("phrase") or "").strip()
        pos = fc.locate(ch, phrase) if phrase else None
        if pos is None:
            continue
        rec["money"].append({"phrase": phrase, "kind": mo.get("kind") or "money", "pos": pos})
    for c in _list(data, "customs"):
        pos = at(c)
        if pos is None or not (c.get("custom") or "").strip():
            continue
        rec["customs"].append({"custom": c["custom"].strip(), "evidence": c.get("evidence", ""), "pos": pos})
    for d in _list(data, "departures"):
        name = fc.canonical(d.get("name", ""), people) or (d.get("name") or "").strip()
        pos = at(d, [name]) if name else None
        if pos is None:
            continue
        last = (d.get("last_words") or "").strip().strip('"\u201c\u201d')
        rec["departures"].append({"name": name, "how": str(d.get("how") or "")[:160], "pos": pos,
                                  "last_words": last if last and fc.verbatim(ch, last) else ""})
    for c in _list(data, "clues"):
        pos = at(c)
        if pos is None or not (c.get("text") or "").strip():
            continue
        rec["clues"].append({"text": c["text"].strip()[:200], "evidence": c.get("evidence", ""), "pos": pos})
    rec["relations"] = rec["relations"][:12]
    out = {"chapter": ch["index"], "part": part, "end": end_pos}
    out.update({k: rec[k] for k in PART_KEYS[part]})
    return out


def ensure(book_id: str, position: int, part: str = "people") -> dict:
    """Extract one part for every story chapter up to the reader's chapter (parallel, kept). Returns {chapter: record}."""
    b = fc.book(book_id)
    upto = fc.chapter_of(b, position)
    first = fc.first_story_chapter(b)
    with fc.lock_for(f"world:{book_id}"):
        have = fc.side_load(book_id).get("world", {})

        def done(ch: dict) -> bool:
            rec = have.get(str(ch["index"])) or {}
            return rec.get("v") == VERSION and part in rec.get("parts", [])
        todo = [ch for ch in b["chapters"][first: upto + 1] if ch["passages"] and not done(ch)]
        if todo:
            # the Brain supplies the names for canonicalisation; build it up to here first
            fc.people_at(book_id, position, build=True)
            recs, error = [], None
            with ThreadPoolExecutor(max_workers=4) as pool:
                futures = [pool.submit(_extract_chapter, book_id, b, ch, part) for ch in todo]
                for f in futures:
                    try:
                        recs.append(f.result())
                    except sarvam.CreditsExhausted:
                        raise
                    except Exception as e:  # keep the chapters that worked; the rest retry next time
                        logging.warning("fiction world pass failed for a chapter: %s", e)
                        error = e

            def save(s: dict) -> None:
                w = s.setdefault("world", {})
                for r in recs:
                    cur = w.get(str(r["chapter"])) or {}
                    if cur.get("v") != VERSION:
                        cur = {"chapter": r["chapter"], "v": VERSION, "parts": []}
                    cur.update({k: v for k, v in r.items() if k != "part"})
                    cur["parts"] = sorted(set(cur.get("parts", [])) | {part})
                    w[str(r["chapter"])] = cur
            fc.side_update(book_id, save)
            graph.project_async(book_id)
            if error and not recs:
                raise error if isinstance(error, sarvam.SarvamError) else sarvam.SarvamError(str(error))
        world = fc.side_load(book_id).get("world", {})
    return {int(k): v for k, v in world.items() if int(k) <= upto}


PART_OF = {k: part for part, keys in PART_KEYS.items() for k in keys}


def items(book_id: str, position: int, key: str, pos_field: str = "pos") -> list[dict]:
    """All items of one kind up to the reader's position, in reading order, with their chapter."""
    out = []
    for c, rec in sorted(ensure(book_id, position, PART_OF[key]).items()):
        for it in rec.get(key, []):
            if it.get(pos_field) is not None and it[pos_field] <= position:
                out.append({**it, "chapter": c})
    return sorted(out, key=lambda x: x[pos_field])


# ---------- F10 / RD1 / RD2: relationship web ----------

def fold_people(names: set[str]) -> dict[str, str]:
    """"Elizabeth" and "Elizabeth Bennet" are one person: fold a short name into its unique longer form."""
    merge = {}
    for n in names:
        longer = [m for m in names if m != n and m.lower().startswith(n.lower() + " ")]
        if len(longer) == 1:
            merge[n] = longer[0]
    return merge


def _favourites_first(book_id: str, position: int, nodes: dict) -> list[dict]:
    """The people this reader follows lead the relationship lens."""
    fav = reader_model.known_favourites(book_id, position)
    for n in nodes.values():
        n["favourite"] = n["name"] in fav
    return sorted(nodes.values(), key=lambda n: (fav.index(n["name"]) if n["favourite"] else len(fav), n["first_pos"]))


def relations(book_id: str, position: int) -> dict:
    rels = items(book_id, position, "relations")  # extracts any chapter not read yet
    if graph.enabled():
        stored = graph.relations_upto(book_id, position, expect=len(rels))
        if stored is not None:
            return stored
        graph.project_async(book_id)  # behind or unreachable: serve from the store this time
    return web(book_id, position, rels)


def web(book_id: str, position: int, rels: list[dict]) -> dict:
    """Nodes and links from relation snapshots already cut off at the reader's position."""
    people = fc.people_at(book_id, position, build=False)
    first = {p["name"]: p for p in people}
    merge = fold_people({n for r in rels for n in (r["a"], r["b"])} | set(first))
    links: dict[tuple[str, str], dict] = {}
    for r in rels:
        r = {**r, "a": merge.get(r["a"], r["a"]), "b": merge.get(r["b"], r["b"])}
        if r["a"] == r["b"]:
            continue
        key = tuple(sorted([r["a"], r["b"]]))
        snap = {"pos": r["pos"], "chapter": r["chapter"], "kind": r["kind"], "label": r["label"], "weather": r["weather"]}
        if key not in links:
            links[key] = {"id": f"{key[0]}|{key[1]}", "a": key[0], "b": key[1], "since_pos": r["pos"],
                          "since_chapter": r["chapter"], "history": [snap]}
        else:
            links[key]["history"].append(snap)
    nodes: dict[str, dict] = {}
    for link in links.values():
        for n in (link["a"], link["b"]):
            if n not in nodes:
                p = first.get(n)
                nodes[n] = {"name": n, "about": (p or {}).get("about", ""), "first_chapter": (p or {}).get("first_chapter", link["since_chapter"]),
                            "first_pos": link["since_pos"], "met": p is not None}
            nodes[n]["first_pos"] = min(nodes[n]["first_pos"], link["since_pos"])
    out_links = []
    for link in links.values():
        last = link["history"][-1]
        out_links.append({**link, "kind": last["kind"], "label": last["label"], "weather": last["weather"]})
    b = fc.book(book_id)
    return {"position": position, "chapter": fc.chapter_of(b, position),
            "chapters": [{"index": c["index"], "title": c["title"], "start": c["start"]}
                         for c in b["chapters"] if c["start"] <= position],
            "nodes": _favourites_first(book_id, position, nodes), "links": out_links}


def forecast(book_id: str, a: str, b_: str, weather: str, confidence: float, position: int, chapters_ahead: int = 2) -> dict:
    """RD2: seal a forecast for a link; it opens once the reader passes the target chapter."""
    if weather not in WEATHER:
        raise ValueError("Forecast must be sun, cloud or storm.")
    bk = fc.book(book_id)
    target = min(fc.chapter_of(bk, position) + max(1, chapters_ahead), len(bk["chapters"]) - 1)
    key = sorted([a, b_])
    env = {"id": fc.new_id(), "a": key[0], "b": key[1], "forecast": weather, "confidence": max(0.0, min(1.0, confidence)),
           "position": position, "target_chapter": target, "status": "sealed"}
    fc.side_update(book_id, lambda s: s.setdefault("forecasts", []).append(env))
    return {k: v for k, v in env.items() if k != "target_chapter"} | {"opens_after_chapter": target}


def forecasts(book_id: str, position: int) -> list[dict]:
    bk = fc.book(book_id)
    out = []
    envs = fc.side_load(book_id).get("forecasts", [])
    opened: dict[str, dict] = {}
    for e in envs:
        if e["position"] > position:
            continue
        view = {k: v for k, v in e.items() if k != "target_chapter"}
        target_end = bk["chapters"][e["target_chapter"]]["end"] - 1
        if e["status"] == "sealed" and position >= target_end:
            web = relations(book_id, target_end)
            link = next((l for l in web["links"] if l["a"] == e["a"] and l["b"] == e["b"]), None)
            actual = link["weather"] if link else None
            res = {"status": "opened", "actual": actual, "label": link["label"] if link else None,
                   "correct": actual == e["forecast"] if actual else None}
            opened[e["id"]] = res
            view.update(res)
        elif e["status"] == "sealed":
            view["opens_after_chapter"] = e["target_chapter"]
        out.append(view)
    if opened:
        def save(s: dict) -> None:
            for e in s.get("forecasts", []):
                if e["id"] in opened:
                    e.update(opened[e["id"]])
        fc.side_update(book_id, save)
    return out


# ---------- FS1: glossary + lore codex ----------

def codex(book_id: str, position: int) -> dict:
    """Terms are locked (name only) from first mention until the book explains them; places and
    factions unlock with what the book says about them."""
    world = ensure(book_id, position, "world")
    raw_terms = [(c, t) for c, rec in sorted(world.items()) for t in rec.get("terms", []) if t["first_pos"] <= position]
    raw_places = items(book_id, position, "places")
    raw_factions = items(book_id, position, "factions")
    fold = _fold({t["term"] for _, t in raw_terms} | {p["name"] for p in raw_places} | {f["name"] for f in raw_factions})
    k = lambda n: fold.get(n.lower(), n.lower())  # noqa: E731
    entries: dict[str, dict] = {}
    for p in raw_places:
        e = entries.setdefault(k(p["name"]), {"term": p["name"], "kind": "place", "first_pos": p["pos"], "first_chapter": p["chapter"],
                                             "state": "locked", "meaning": "", "explained_chapter": None})
        if e["state"] == "locked" and p["description"]:
            e.update(state="unlocked", meaning=p["description"], explained_chapter=p["chapter"])
    for f in raw_factions:
        e = entries.setdefault(k(f["name"]), {"term": f["name"], "kind": "faction", "first_pos": f["pos"], "first_chapter": f["chapter"],
                                             "state": "locked", "meaning": "", "explained_chapter": None, "members": []})
        e["members"] = list(dict.fromkeys((e.get("members") or []) + f["members"]))[:16]
        if e["state"] == "locked" and f["description"]:
            e.update(state="unlocked", meaning=f["description"], explained_chapter=f["chapter"])
    for c, t in raw_terms:
        e = entries.setdefault(k(t["term"]), {"term": t["term"], "kind": t["kind"], "first_pos": t["first_pos"], "first_chapter": c,
                                             "state": "locked", "meaning": "", "explained_chapter": None})
        e["first_pos"] = min(e["first_pos"], t["first_pos"])
        if e["state"] == "locked" and t.get("explained_pos") is not None and t["explained_pos"] <= position:
            e.update(state="unlocked", meaning=t["meaning"], explained_chapter=c)
    out = sorted(entries.values(), key=lambda e: e["first_pos"])
    return {"position": position, "entries": out,
            "counts": {"unlocked": sum(e["state"] == "unlocked" for e in out), "locked": sum(e["state"] == "locked" for e in out)}}


# ---------- FS2: places/factions map + journey line ----------

def _fold(names: set[str]) -> dict[str, str]:
    """Lower-case name -> key: "Netherfield Park" and "Netherfield House" fold into "netherfield"."""
    low = {n.lower() for n in names if n}
    out = {}
    for n in low:
        shorter = [m for m in low if m != n and n.startswith(m + " ")]
        out[n] = min(shorter, key=len) if shorter else n
    return out


def world_map(book_id: str, position: int) -> dict:
    raw = items(book_id, position, "places")
    moves = items(book_id, position, "moves")
    names = {p["name"] for p in raw} | {m["to"] for m in moves} | {m["from"] for m in moves if m["from"]}
    key = _fold(names)
    k = lambda n: key.get(n.lower(), n.lower())  # noqa: E731
    places: dict[str, dict] = {}
    for p in raw:
        e = places.setdefault(k(p["name"]), {"name": p["name"], "kind": p["kind"], "description": p["description"],
                                            "first_pos": p["pos"], "first_chapter": p["chapter"], "near": set(), "aka": set()})
        if len(p["name"]) < len(e["name"]):
            e["aka"].add(e["name"])
            e["name"] = p["name"]
        elif p["name"] != e["name"]:
            e["aka"].add(p["name"])
        if not e["description"] and p["description"]:
            e["description"] = p["description"]
        e["near"].update(k(n) for n in p["near"])
    for m in moves:
        for n in (m["from"], m["to"]):
            if n and k(n) not in places:
                places[k(n)] = {"name": n, "kind": "other", "description": "", "first_pos": m["pos"],
                                "first_chapter": m["chapter"], "near": set(), "aka": set()}
    edges: dict[tuple[str, str], dict] = {}
    for pk, p in places.items():
        for n in p["near"]:
            if n in places and n != pk:
                ek = tuple(sorted([pk, n]))
                edges.setdefault(ek, {"a": places[ek[0]]["name"], "b": places[ek[1]]["name"], "kind": "near", "travelled_by": []})
    journeys: dict[str, list[dict]] = {}
    who = fold_people({m["who"] for m in moves} | {p["name"] for p in fc.people_at(book_id, position, build=False)})
    for m in moves:
        m = {**m, "who": who.get(m["who"], m["who"])}
        to, frm = k(m["to"]), k(m["from"]) if m["from"] else ""
        if frm and frm != to:
            ek = tuple(sorted([frm, to]))
            e = edges.setdefault(ek, {"a": places[ek[0]]["name"], "b": places[ek[1]]["name"], "kind": "route", "travelled_by": []})
            e["kind"] = "route"
            if m["who"] not in e["travelled_by"]:
                e["travelled_by"].append(m["who"])
        if frm != to:
            journeys.setdefault(m["who"], []).append({"from": places[frm]["name"] if frm else "", "to": places[to]["name"],
                                                       "pos": m["pos"], "chapter": m["chapter"]})
    factions: dict[str, dict] = {}
    for f in items(book_id, position, "factions"):
        fk = f["name"].lower().removeprefix("the ").removesuffix(" family").removesuffix(" household").rstrip("es").rstrip("s")
        e = factions.setdefault(fk, {"name": f["name"], "description": f["description"], "members": [], "first_chapter": f["chapter"]})
        e["members"] = list(dict.fromkeys(e["members"] + f["members"]))[:16]
    return {"position": position,
            "places": [{**{x: v for x, v in p.items() if x not in ("near", "aka")}, "aka": sorted(p["aka"])}
                       for p in sorted(places.values(), key=lambda p: p["first_pos"])],
            "edges": list(edges.values()),
            "factions": list(factions.values()),
            "journeys": [{"who": w, "steps": steps} for w, steps in journeys.items()]}
