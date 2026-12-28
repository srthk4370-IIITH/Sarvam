"""Community posts in the reels, and the rhythm the reels are mixed in (PRD 7.15, FY2b).

Every post and reply goes through the viewer's `forum.View`, so anything from further into the book
than the viewer arrives as a sealed teaser with no title, body, flair or replies.
"""

from __future__ import annotations

import time

from app import you
from app.forum import store as forum
from app.social import store_social as db

BODY_CHARS = 400
REPLY_CHARS = 220
REPLIES = 2
MAX_TEASERS = 2
MAX_RUN = 2
# which queue each place in the feed would like to draw from
RHYTHM = ("own", "talk", "people", "own", "talk", "friends", "teaser")


def _weights(uid: str, shelf: dict[str, int], work_of_book) -> dict[str, float]:
    """The books read longest and latest pull their discussions up."""
    rows = sorted(you.load_user(uid).get("books", {}).items(),
                  key=lambda kv: (kv[1].get("seconds") or 0, kv[1].get("last_at") or 0), reverse=True)
    out: dict[str, float] = {}
    for rank, (book_id, _) in enumerate(rows):
        w = work_of_book(book_id)
        if w and w["work_id"] in shelf:
            out.setdefault(w["work_id"], 1 + 1 / (rank + 1))
    return out


def _rank(post: dict, weight: float, now: float) -> float:
    latest = post.get("last_at") or post["at"]
    activity = max(0, post.get("score", 0)) + 1 + 1.5 * post.get("comments", 0)
    return weight * activity / (max(0.0, now - latest) / 86400 + 1) ** 0.6


def _reply(view: forum.View, comments: list[dict]) -> tuple[list[dict], int]:
    """The best top-level replies the viewer may read, and how many of the others stay sealed."""
    shown, sealed = [], 0
    for c in sorted((c for c in comments if not c.get("parent_id")), key=lambda c: (-c.get("score", 0), c["at"])):
        shaped = view.comment(c)
        if shaped["sealed"]:
            sealed += 1
        elif len(shown) < REPLIES and shaped["body"]:
            shown.append({"id": c["id"], "by": shaped["author"], "text": shaped["body"][:REPLY_CHARS],
                          "score": shaped["score"]})
    return shown, sealed


def _open_reel(view: forum.View, post: dict, comments: list[dict], w: dict) -> dict:
    shaped = view.post(post)
    title, body = shaped.get("title") or "", shaped.get("body") or ""
    if shaped.get("untitled") and (body or shaped.get("line")):
        title = ""  # it is only the first words of what follows
    if quoted := (shaped.get("line") or {}).get("text"):
        body = f"“{quoted}”\n\n{body}".strip()
    replies, sealed_replies = _reply(view, comments)
    theory = post["flair"] == "theory"
    reel = {"id": f"post:{post['id']}", "kind": "theory" if theory else "discussion", "work": forum.work_card(w),
            "chapter": post["chapter"], "title": title, "flair": post["flair"],
            "text": body if len(body) <= BODY_CHARS else body[:BODY_CHARS].rsplit(" ", 1)[0] + "…",
            "by": shaped["author"], "post_id": post["id"], "score": shaped["score"], "my_vote": shaped["my_vote"],
            "comments": shaped["comments"], "replies": replies, "sealed_replies": sealed_replies, "sealed": False,
            "your_chapter": view.sealer.chapter(w["work_id"])}
    if theory:
        reel["poll"] = {"up": post.get("up", 0), "down": post.get("down", 0)}
    return reel


def _teaser(view: forum.View, post: dict, w: dict) -> dict:
    """Built from safe fields only: nothing the post or its replies say."""
    return {"id": f"post:{post['id']}", "kind": "discussion", "work": forum.work_card(w), "chapter": post["chapter"],
            "by": view.card(post["author_id"]), "post_id": post["id"], "comments": post.get("comments", 0), "sealed": True,
            "your_chapter": view.sealer.chapter(w["work_id"])}


def community(uid: str, view: forum.View, work_of_book, limit: int = 20) -> tuple[list[dict], list[dict]]:
    """(discussions the viewer may read, best first; sealed teasers, nearest chapter first)."""
    view.sealer.chapter("")  # load the viewer's shelf
    shelf = view.sealer._have
    weights, now = _weights(uid, shelf, work_of_book), time.time()
    open_, sealed = [], []
    for work_id in shelf:
        w = forum.catalog().get(work_id)
        if not w:
            continue
        forum.ensure_moved(forum.code_of(work_id))
        for post in db.find("forum_posts", {"work_id": work_id, "listed": True, "hidden": {"$ne": True},
                                            "author_id": {"$nin": sorted(view.hidden)}}, desc=True, limit=200):
            if view.sealer.sealed(work_id, post["chapter"], post["author_id"]):
                sealed.append((post["chapter"] - (shelf.get(work_id) or 0), -post["at"], post, w))
            else:
                open_.append((_rank(post, weights.get(work_id, 1), now), post, w))
    open_.sort(key=lambda x: (-x[0], x[1]["id"]))
    sealed.sort(key=lambda x: x[:2])
    best, teasers = open_[:limit], sealed[:MAX_TEASERS]
    # replies only for the posts that are shown, in one query
    by_post: dict[str, list[dict]] = {}
    for c in db.find("forum_comments", {"post_id": {"$in": [p["id"] for _, p, _ in best]}}) if best else []:
        by_post.setdefault(c["post_id"], []).append(c)
    view.prime([p for _, p, _ in best] + [c for rows in by_post.values() for c in rows])
    return ([_open_reel(view, p, view.visible(by_post.get(p["id"], [])), w) for _, p, w in best],
            [_teaser(view, p, w) for _, _, p, w in teasers])


def _family(reel: dict) -> str:
    return "sealed" if reel.get("sealed") else reel["kind"]


def mix(queues: dict[str, list[dict]], page: int) -> list[dict]:
    """Draw from the queues in rhythm, never more than two of one kind in a row. Once only one kind is
    left, the rest wait for another day, unless there isn't yet a full page to show."""
    queues = {name: list(q) for name, q in queues.items()}
    out: list[dict] = []
    beat = 0
    while any(queues.values()):
        run = {_family(r) for r in out[-MAX_RUN:]}
        barred = run.pop() if len(out) >= MAX_RUN and len(run) == 1 else None
        for step in range(len(RHYTHM)):
            queue = queues.get(RHYTHM[(beat + step) % len(RHYTHM)]) or []
            found = next((i for i, r in enumerate(queue) if _family(r) != barred), None)
            if found is not None:
                out.append(queue.pop(found))
                beat += step + 1
                break
        else:
            if len(out) >= page:
                break
            out.append(next(q for q in queues.values() if q).pop(0))
    # never lead with a locked reel
    first = next((i for i, r in enumerate(out) if not r.get("sealed")), 0)
    if first:
        out.insert(0, out.pop(first))
    return out
