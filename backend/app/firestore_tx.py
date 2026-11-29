from typing import Any, Callable

from fastapi import HTTPException
from google.cloud import firestore as gcf

from app.models import (
    MemoryUpdate,
    OccurrenceUpdate,
    PreferencesUpsert,
    ProposalAccept,
    ProposalReject,
)


def _run_tx(db: Any, fn: Callable[[Any], dict]) -> dict:
    # Allows pytest's in-memory fake DB to execute the exact same transaction logic offline
    if hasattr(db, "run_test_transaction"):
        return db.run_test_transaction(fn)
    return gcf.transactional(fn)(db.transaction())


def update_memory_tx(
    db: Any,
    circle_id: str,
    memory_id: str,
    payload: MemoryUpdate,
    caller_role: str,
) -> dict:
    if caller_role == "diarist" and payload.approvalStatus not in {"approved", "rejected", "revoked"}:
        raise HTTPException(status_code=403, detail="Diarist can only approve, reject, or revoke")
    if caller_role == "contributor" and payload.approvalStatus not in {"revised", "revoked"}:
        raise HTTPException(status_code=403, detail="Contributor can only revise or revoke")

    mem_ref = db.document(f"circles/{circle_id}/sharedMemories/{memory_id}")

    def _txn(tx):
        snap = mem_ref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(status_code=404, detail="Memory not found")
        cur = snap.to_dict()
        if cur.get("revision") != payload.baseRevision:
            raise HTTPException(status_code=409, detail="CONFLICT_REVISION_MISMATCH")

        new_rev = cur["revision"] + 1
        updates: dict[str, Any] = {
            "approvalStatus": payload.approvalStatus,
            "revision": new_rev,
            "updatedAt": gcf.SERVER_TIMESTAMP,
        }
        if payload.value is not None:
            updates["value"] = payload.value

        tx.update(mem_ref, updates)
        return {
            "id": memory_id,
            "approvalStatus": payload.approvalStatus,
            "revision": new_rev,
        }

    return _run_tx(db, _txn)


def accept_proposal_tx(
    db: Any,
    circle_id: str,
    proposal_id: str,
    payload: ProposalAccept,
) -> dict:
    prop_ref = db.document(f"circles/{circle_id}/proposals/{proposal_id}")
    task_ref = db.document(f"circles/{circle_id}/tasks/{payload.taskId}")
    occ_ref = db.document(f"circles/{circle_id}/occurrences/{payload.occurrenceId}")
    op_ref = db.document(f"circles/{circle_id}/operations/{payload.operationId}")

    def _txn(tx):
        op_snap = op_ref.get(transaction=tx)
        prop_snap = prop_ref.get(transaction=tx)

        # Idempotent retry: return 200 with the original committed IDs without duplicating
        if op_snap.exists:
            existing = op_snap.to_dict() or {}
            return {
                "status": "already_committed",
                "proposalId": proposal_id,
                "taskId": existing.get("taskId", payload.taskId),
                "occurrenceId": existing.get("occurrenceId", payload.occurrenceId),
                "scheduledAt": existing.get("scheduledAt", payload.scheduledAtIso),
                "revision": 1,
            }

        if not prop_snap.exists:
            raise HTTPException(status_code=404, detail="Proposal not found")

        prop = prop_snap.to_dict()
        if prop.get("revision") != payload.baseRevision:
            raise HTTPException(status_code=409, detail="CONFLICT_REVISION_MISMATCH")
        if prop.get("status") != "pending":
            raise HTTPException(status_code=409, detail="CONFLICT_PROPOSAL_NOT_PENDING")

        now = gcf.SERVER_TIMESTAMP
        tx.update(
            prop_ref,
            {"status": "accepted", "revision": prop["revision"] + 1, "updatedAt": now},
        )
        tx.set(
            task_ref,
            {
                "id": payload.taskId,
                "circleId": circle_id,
                "authorId": prop["authorId"],
                "recipientId": prop["recipientId"],
                "title": prop["title"],
                "startDate": prop["startDate"],
                "scheduledTime": prop["scheduledTime"],
                "zone": prop["zone"],
                "source": prop.get("source", ""),
                "status": "accepted",
                "revision": 1,
                "updatedAt": now,
            },
        )
        tx.set(
            occ_ref,
            {
                "id": payload.occurrenceId,
                "taskId": payload.taskId,
                "scheduledAt": payload.scheduledAtIso,
                "status": "scheduled",
                "acknowledgedAt": None,
                "doneAt": None,
                "snoozeUntil": None,
                "revision": 1,
                "updatedAt": now,
            },
        )
        tx.set(
            op_ref,
            {
                "committedAt": now,
                "proposalId": proposal_id,
                "taskId": payload.taskId,
                "occurrenceId": payload.occurrenceId,
                "scheduledAt": payload.scheduledAtIso,
            },
        )
        return {
            "status": "committed",
            "proposalId": proposal_id,
            "taskId": payload.taskId,
            "occurrenceId": payload.occurrenceId,
            "scheduledAt": payload.scheduledAtIso,
            "revision": 1,
        }

    return _run_tx(db, _txn)


def reject_proposal_tx(
    db: Any,
    circle_id: str,
    proposal_id: str,
    payload: ProposalReject,
) -> dict:
    prop_ref = db.document(f"circles/{circle_id}/proposals/{proposal_id}")

    def _txn(tx):
        snap = prop_ref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(status_code=404, detail="Proposal not found")
        cur = snap.to_dict()
        if cur.get("revision") != payload.baseRevision:
            raise HTTPException(status_code=409, detail="CONFLICT_REVISION_MISMATCH")
        new_rev = cur["revision"] + 1
        tx.update(
            prop_ref,
            {"status": "rejected", "revision": new_rev, "updatedAt": gcf.SERVER_TIMESTAMP},
        )
        return {"proposalId": proposal_id, "status": "rejected", "revision": new_rev}

    return _run_tx(db, _txn)


def update_occurrence_tx(
    db: Any,
    circle_id: str,
    occurrence_id: str,
    payload: OccurrenceUpdate,
) -> dict:
    occ_ref = db.document(f"circles/{circle_id}/occurrences/{occurrence_id}")

    def _txn(tx):
        snap = occ_ref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(status_code=404, detail="Occurrence not found")
        cur = snap.to_dict()
        if cur.get("revision") != payload.baseRevision:
            raise HTTPException(status_code=409, detail="CONFLICT_REVISION_MISMATCH")

        new_rev = cur["revision"] + 1
        tx.update(
            occ_ref,
            {
                "status": payload.status,
                "acknowledgedAt": payload.acknowledgedAt,
                "doneAt": payload.doneAt,
                "snoozeUntil": payload.snoozeUntil,
                "revision": new_rev,
                "updatedAt": gcf.SERVER_TIMESTAMP,
            },
        )
        return {
            "occurrenceId": occurrence_id,
            "status": payload.status,
            "acknowledgedAt": payload.acknowledgedAt,
            "doneAt": payload.doneAt,
            "snoozeUntil": payload.snoozeUntil,
            "revision": new_rev,
        }

    return _run_tx(db, _txn)


def upsert_preferences_tx(
    db: Any,
    circle_id: str,
    recipient_id: str,
    payload: PreferencesUpsert,
) -> dict:
    pref_ref = db.document(f"circles/{circle_id}/preferences/{recipient_id}")

    def _txn(tx):
        snap = pref_ref.get(transaction=tx)
        cur_rev = snap.to_dict().get("revision", 0) if snap.exists else 0
        if snap.exists and cur_rev != payload.baseRevision:
            raise HTTPException(status_code=409, detail="CONFLICT_REVISION_MISMATCH")

        new_rev = cur_rev + 1
        tx.set(
            pref_ref,
            {
                "id": recipient_id,
                "recipientId": recipient_id,
                "mode": payload.mode,
                "times": payload.times or [],
                "intervalMinutes": payload.intervalMinutes,
                "zone": payload.zone,
                "quietHours": payload.quietHours.model_dump(),
                "enabled": payload.enabled,
                "revision": new_rev,
                "updatedAt": gcf.SERVER_TIMESTAMP,
            },
        )
        return {"id": recipient_id, "revision": new_rev, "enabled": payload.enabled}

    return _run_tx(db, _txn)