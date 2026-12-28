"""Every database index the app relies on. ensure() is idempotent; a failure is logged and never stops the app."""

from __future__ import annotations

import logging
import threading

from app import graph, store
from app.social import moderation, store_social

log = logging.getLogger(__name__)


def _k(*fields: str) -> list[tuple[str, int]]:
    """"-name" = descending."""
    return [(f.lstrip("-"), -1 if f.startswith("-") else 1) for f in fields]


# documents (store_mongo.py); "_id" is indexed by Mongo itself
MAIN = {
    "books": [_k("-_updated")],
    "sidecars": [_k("book_id"), _k("kind")],
    "vectors": [_k("book_id", "pos")],
    "shared": [_k("kind")],
    "catalogue": [_k("n")],
}

# social_<name>; every find, count and sort in app/social, app/forum, the feed and reviews
SOCIAL = {
    "profiles": [_k("name_keys")],  # handle is unique, made separately
    "friends": [_k("users", "status", "-at", "-_id"), _k("users", "-at")],
    "blocks": [_k("by"), _k("target")],
    "invites": [_k("uid")],
    "reports": [_k("target_id")],
    "unseals": [_k("by", "item")],
    "chats": [_k("members", "-at"), _k("invited", "-at")],
    "messages": [_k("chat_id", "-at"), _k("author_id", "kind", "-at"), _k("audio_id"),
                 _k("chat_id", "kind", "-at")],
    "translations": [_k("message_id"), _k("audio_id")],
    "lines": [_k("work_id", "-at"), _k("author_id", "-at"), _k("audio_id")],
    "favourites": [_k("owner", "-at", "-_id"), _k("owner", "kind", "-at", "-_id"), _k("owner", "kind", "ref")],
    "reviews": [_k("work_id", "-at"), _k("uid"), _k("helpful")],
    "audio_meta": [_k("owner")],
    "audio": [_k("owner")],
    "forum_posts": [_k("work_id", "listed", "-rank", "-_id"), _k("work_id", "listed", "-at", "-_id"),
                    _k("work_id", "listed", "-score", "-at", "-_id"), _k("work_id", "thread"),
                    _k("author_id", "-at")],
    "forum_comments": [_k("post_id", "parent_id", "at", "_id"), _k("post_id", "root_id"), _k("post_id", "author_id"),
                       _k("work_id", "book_id", "passage_start"), _k("author_id")],
    "forum_votes": [_k("uid", "target"), _k("target")],
    "forum_members": [_k("work_id"), _k("uid")],
    "readers": [_k("uid")],
    "reached": [_k("uid")],
    "moderation_queue": [_k("status", "at")],
    "picture_uploads": [_k("uid", "at")],
}


def _create(collection, keys: list, **options) -> None:
    try:
        collection.create_index(keys, **options)
    except Exception:
        log.warning("Index %s on %s was not created", keys, collection.name, exc_info=True)


def _unique_handle(profiles) -> None:
    try:
        twice = list(profiles.aggregate([{"$group": {"_id": "$handle", "n": {"$sum": 1}}},
                                         {"$match": {"n": {"$gt": 1}}}]))
    except Exception:
        log.warning("Could not look for duplicate handles", exc_info=True)
        return
    if twice:
        log.error("Handles used twice, so no unique index: %s", ", ".join(str(t["_id"]) for t in twice))
        _create(profiles, _k("handle"), name="handle_plain")
    else:
        _create(profiles, _k("handle"), unique=True, name="handle_unique")


def _graph() -> None:
    if not graph.enabled():
        return
    try:
        with graph.driver().session() as session:
            for query in graph.INDEXES:
                try:
                    session.run(query).consume()
                except Exception:
                    log.warning("Neo4j index was not created: %s", query, exc_info=True)
    except Exception:
        log.warning("Neo4j indexes skipped", exc_info=True)


def ensure() -> None:
    db = getattr(store.backend, "db", None)
    if db is not None:
        for name, indexes in MAIN.items():
            for keys in indexes:
                _create(db[name], keys)
        for name, indexes in SOCIAL.items():
            for keys in indexes:
                _create(db[f"social_{name}"], keys)
        _unique_handle(db["social_profiles"])
    _graph()


def start() -> None:
    """At app start, in the background: indexes, then anything still waiting for a second look."""

    def work() -> None:
        try:
            ensure()
            if store_social.count("moderation_queue", {"status": "pending"}):
                moderation.kick()
        except Exception:
            log.warning("Startup indexing failed", exc_info=True)

    threading.Thread(target=work, name="indexes", daemon=True).start()
