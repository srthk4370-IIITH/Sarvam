"""Community posts in the reels, and the rhythm the reels are mixed in (PRD 7.15, FY2b).

Every post and reply goes through the viewer's `forum.View`, so anything from further into the book
than the viewer arrives as a sealed teaser with no title, body, flair or replies.
"""

from __future__ import annotations

import time

from app import you
from app.forum import store as forum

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


def _rank(post: dict, comments: list[dict], weight: float, now: float) -> float:
    latest = max([post["at"], *(c["at"] for c in comments)])
    activity = max(0, forum.score(post)) + 1 + 1.5 * len(comments)
    return weight * activity / (max(0.0, now - latest) / 86400 + 1) ** 0.6


def _reply(view: forum.View, comments: list[dict]) -> tuple[list[dict], int]:
    """The best top-level replies the viewer may read, and how many of the others stay sealed."""
    shown, sealed = [], 0
    for c in sorted((c for c in comments if not c.get("parent_id")), key=lambda c: (-forum.score(c), c["at"])):
        shaped = view.comment(c)
        if shaped["sealed"]:
            sealed += 1
        elif len(shown) < REPLIES:
            shown.append({"id": c["id"], "by": shaped["author"], "text": shaped["body"][:REPLY_CHARS],
                          "score": shaped["score"]})
    return shown, sealed


def _open_reel(view: forum.View, post: dict, comments: list[dict], w: dict) -> dict:
    shaped = view.post(post, {"comments": {c["id"]: c for c in comments}})
    title, body = shaped.get("title") or "", shaped.get("body") or ""
    replies, sealed_replies = _reply(view, comments)
    theory = post["flair"] == "theory"
    reel = {"id": f"post:{post['id']}", "kind": "theory" if theory else "discussion", "work": forum.work_card(w),
            "chapter": post["chapter"], "title": title, "flair": post["flair"],
            "text": body if len(body) <= BODY_CHARS else body[:BODY_CHARS].rsplit(" ", 1)[0] + "…",
            "by": shaped["author"], "post_id": post["id"], "score": shaped["score"], "my_vote": shaped["my_vote"],
            "comments": shaped["comments"], "replies": replies, "sealed_replies": sealed_replies, "sealed": False,
            "your_chapter": view.sealer.chapter(w["work_id"])}
    if theory:
        votes = post.get("votes", {}).values()
        reel["poll"] = {"up": sum(v > 0 for v in votes), "down": sum(v < 0 for v in votes)}
    return reel


def _teaser(view: forum.View, post: dict, comments: list[dict], w: dict) -> dict:
    """Built from safe fields only: nothing the post or its replies say."""
    return {"id": f"post:{post['id']}", "kind": "discussion", "work": forum.work_card(w), "chapter": post["chapter"],
            "by": view.card(post["author_id"]), "post_id": post["id"], "comments": len(comments), "sealed": True,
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
        doc = forum.read(work_id)
        by_post: dict[str, list[dict]] = {}
        for c in doc["comments"].values():
            if c.get("post_id"):
                by_post.setdefault(c["post_id"], []).append(c)
        for post in doc["posts"].values():
            if post["author_id"] in view.hidden:
                continue
            comments = view.visible(by_post.get(post["id"], []))
            if "thread" in post and not comments:  # an empty chapter thread is not a discussion
                continue
            if view.sealer.sealed(work_id, post["chapter"], post["author_id"]):
                sealed.append((post["chapter"] - (shelf.get(work_id) or 0), -post["at"], post, comments, w))
            else:
                open_.append((_rank(post, comments, weights.get(work_id, 1), now), post, comments, w))
    open_.sort(key=lambda x: (-x[0], x[1]["id"]))
    sealed.sort(key=lambda x: x[:2])
    return ([_open_reel(view, p, c, w) for _, p, c, w in open_[:limit]],
            [_teaser(view, p, c, w) for _, _, p, c, w in sealed[:MAX_TEASERS]])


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
