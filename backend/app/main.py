"""Anchor FastAPI: the only writer to Firestore.

Shaped to match Role 1's web/src/firebase/apiClient.ts exactly:
  GET    /healthz
  POST   /api/v1/circles/{circleId}/memories                      contributor
  PATCH  /api/v1/circles/{circleId}/memories/{memoryId}           diarist: approved|rejected; author: revised|revoked
  POST   /api/v1/circles/{circleId}/proposals                     contributor
  POST   /api/v1/circles/{circleId}/proposals/{id}/accept         diarist (recipient)
  POST   /api/v1/circles/{circleId}/proposals/{id}/reject         diarist (recipient)
  PATCH  /api/v1/circles/{circleId}/occurrences/{id}              diarist (recipient)
  PUT    /api/v1/circles/{circleId}/preferences/{recipientId}     contributor, or the diarist for themself

Every call needs:  Authorization: Bearer <Firebase ID token>  and  X-Firebase-AppCheck: <token>.
Errors are FastAPI's default {"detail": "..."} (the web client reads body.detail).
Private diary data never reaches this server.
"""

from __future__ import annotations

import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional
from zoneinfo import ZoneInfo

import firebase_admin
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from firebase_admin import app_check, auth, firestore
from google.cloud.firestore_v1 import Transaction
from pydantic import BaseModel, Field, field_validator

if not firebase_admin._apps:
    # On Cloud Run the default service account is used; locally set GOOGLE_APPLICATION_CREDENTIALS.
    firebase_admin.initialize_app(options={"projectId": os.environ.get("FIREBASE_PROJECT_ID", "storyforge-f5304")})
db = firestore.client()

ENFORCE_APP_CHECK = os.environ.get("ENFORCE_APP_CHECK", "true").lower() != "false"
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://storyforge-f5304.web.app,https://storyforge-f5304.firebaseapp.com",
    ).split(",")
    if o.strip()
]

app = FastAPI(title="Anchor API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "PUT", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Firebase-AppCheck"],
)

TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------- auth
class Caller(BaseModel):
    uid: str
    name: Optional[str] = None


def caller(
    authorization: str = Header(default=""),
    x_firebase_appcheck: str = Header(default=""),
) -> Caller:
    if ENFORCE_APP_CHECK:
        if not x_firebase_appcheck:
            raise HTTPException(401, "App Check token missing")
        try:
            app_check.verify_token(x_firebase_appcheck)
        except Exception:
            raise HTTPException(401, "App Check token invalid")
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign-in token missing")
    try:
        decoded = auth.verify_id_token(authorization.removeprefix("Bearer ").strip())
    except Exception:
        raise HTTPException(401, "Sign-in token invalid or expired")
    return Caller(uid=decoded["uid"], name=decoded.get("name"))


def circle_ref(circle_id: str):
    return db.collection("circles").document(circle_id)


def member(circle_id: str, uid: str) -> dict:
    snap = circle_ref(circle_id).collection("members").document(uid).get()
    if not snap.exists:
        raise HTTPException(403, "Not a member of this circle")
    data = snap.to_dict() or {}
    role = data.get("role")
    if role == "guardian":
        role = "contributor"
    return {"uid": uid, "role": role, "displayName": data.get("displayName", "")}


def require_role(m: dict, *roles: str):
    if m["role"] not in roles:
        raise HTTPException(403, f"Role '{m['role']}' can't do this")


def require_diarist_recipient(circle_id: str, recipient_id: str):
    r = circle_ref(circle_id).collection("members").document(recipient_id).get()
    if not r.exists or (r.to_dict() or {}).get("role") != "diarist":
        raise HTTPException(422, "recipientId must be the diarist of this circle")


def check_revision(current: int, base: int):
    if current != base:
        raise HTTPException(409, f"Revision mismatch: server has {current}, you sent {base}")


# ---------------------------------------------------------------- models
class MemoryIn(BaseModel):
    recipientId: str
    category: Literal["person", "place", "routine", "family"]
    value: str = Field(min_length=1, max_length=500)
    source: str = Field(default="", max_length=300)
    photoUrl: Optional[str] = None

    @field_validator("photoUrl")
    @classmethod
    def only_bundled_photos(cls, v):
        # Only fictional photos shipped with the web app; no uploads of real people.
        if v and not v.startswith("/photos/"):
            raise ValueError("photoUrl must be a bundled /photos/... image")
        return v


class MemoryPatch(BaseModel):
    approvalStatus: Literal["approved", "rejected", "revised", "revoked"]
    baseRevision: int
    value: Optional[str] = Field(default=None, max_length=500)


class ProposalIn(BaseModel):
    recipientId: str
    title: str = Field(min_length=1, max_length=120)
    startDate: str
    scheduledTime: str
    zone: str
    source: str = Field(default="manual", max_length=1000)

    @field_validator("startDate")
    @classmethod
    def date_ok(cls, v):
        if not DATE_RE.match(v):
            raise ValueError("startDate must be YYYY-MM-DD")
        datetime.strptime(v, "%Y-%m-%d")
        return v

    @field_validator("scheduledTime")
    @classmethod
    def time_ok(cls, v):
        if not TIME_RE.match(v):
            raise ValueError("scheduledTime must be HH:MM (24h), already confirmed")
        return v

    @field_validator("zone")
    @classmethod
    def zone_ok(cls, v):
        ZoneInfo(v)
        return v


class AcceptIn(BaseModel):
    baseRevision: int
    operationId: str = Field(default_factory=lambda: str(uuid.uuid4()))


class RejectIn(BaseModel):
    baseRevision: int


class OccurrencePatch(BaseModel):
    action: Literal["acknowledge", "snooze", "done", "undo"]
    baseRevision: int
    operationId: str = Field(default_factory=lambda: str(uuid.uuid4()))
    snoozeMinutes: Optional[int] = Field(default=None, ge=5, le=240)


class QuietHours(BaseModel):
    start: str
    end: str


class PreferenceIn(BaseModel):
    mode: Literal["fixed", "interval"]
    times: Optional[list[str]] = None
    intervalMinutes: Optional[int] = Field(default=None, ge=30, le=720)
    zone: str
    quietHours: QuietHours
    enabled: bool
    baseRevision: int  # 0 when creating

    @field_validator("times")
    @classmethod
    def times_ok(cls, v):
        if v is not None and not all(TIME_RE.match(t) for t in v):
            raise ValueError("times must be HH:MM (24h)")
        return v


# ---------------------------------------------------------------- routes
@app.get("/healthz")
def healthz():
    return {"status": "ok"}


@app.post("/api/v1/circles/{circle_id}/memories")
def propose_memory(circle_id: str, body: MemoryIn, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    require_role(m, "contributor")
    require_diarist_recipient(circle_id, body.recipientId)
    ref = circle_ref(circle_id).collection("sharedMemories").document()
    doc = {
        "id": ref.id,
        "circleId": circle_id,
        "authorId": who.uid,
        "authorName": m["displayName"] or who.name or "Family",
        "recipientId": body.recipientId,
        "category": body.category,
        "value": body.value.strip(),
        "source": body.source or f"{m['displayName']} added this family memory",
        "photoUrl": body.photoUrl,
        "approvalStatus": "proposed",
        "revision": 1,
        "updatedAt": now_iso(),
    }
    ref.set(doc)
    return {"id": ref.id, "approvalStatus": "proposed", "revision": 1}


@app.patch("/api/v1/circles/{circle_id}/memories/{memory_id}")
def update_memory(circle_id: str, memory_id: str, body: MemoryPatch, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    ref = circle_ref(circle_id).collection("sharedMemories").document(memory_id)

    @firestore.transactional
    def run(tx: Transaction):
        snap = ref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(404, "Memory not found")
        cur = snap.to_dict()
        check_revision(cur.get("revision", 1), body.baseRevision)
        status = cur.get("approvalStatus")
        new = body.approvalStatus
        if new in ("approved", "rejected"):
            if m["role"] != "diarist" or cur.get("recipientId") != who.uid:
                raise HTTPException(403, "Only the diarist can approve or reject")
            if status not in ("proposed", "revised"):
                raise HTTPException(409, f"Invalid transition {status} -> {new}")
        else:  # revised / revoked: the author only
            if cur.get("authorId") != who.uid:
                raise HTTPException(403, "Only the author can revise or revoke")
            if status == "revoked":
                raise HTTPException(409, f"Invalid transition {status} -> {new}")
            if new == "revised" and not (body.value or "").strip():
                raise HTTPException(422, "value is required when revising")
        update = {"approvalStatus": new, "revision": cur.get("revision", 1) + 1, "updatedAt": now_iso()}
        if new == "revised":
            update["value"] = body.value.strip()
        tx.update(ref, update)
        return update

    u = run(db.transaction())
    return {"id": memory_id, "approvalStatus": u["approvalStatus"], "revision": u["revision"]}


@app.post("/api/v1/circles/{circle_id}/proposals")
def propose_visit(circle_id: str, body: ProposalIn, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    require_role(m, "contributor")
    require_diarist_recipient(circle_id, body.recipientId)
    ref = circle_ref(circle_id).collection("proposals").document()
    ref.set(
        {
            "id": ref.id,
            "circleId": circle_id,
            "authorId": who.uid,
            "recipientId": body.recipientId,
            "title": body.title.strip(),
            "startDate": body.startDate,
            "scheduledTime": body.scheduledTime,
            "zone": body.zone,
            "source": body.source,
            "status": "pending",
            "revision": 1,
            "updatedAt": now_iso(),
        }
    )
    return {"id": ref.id, "status": "pending", "revision": 1}


def _replay(op_id: str):
    snap = db.collection("operations").document(op_id).get()
    return (snap.to_dict() or {}).get("result") if snap.exists else None


@app.post("/api/v1/circles/{circle_id}/proposals/{proposal_id}/accept")
def accept_proposal(circle_id: str, proposal_id: str, body: AcceptIn, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    require_role(m, "diarist")
    if (prev := _replay(body.operationId)) is not None:
        return prev  # idempotent retry from a flaky phone connection
    c = circle_ref(circle_id)
    pref = c.collection("proposals").document(proposal_id)
    task_ref = c.collection("tasks").document()
    occ_ref = c.collection("occurrences").document()
    op_ref = db.collection("operations").document(body.operationId)

    @firestore.transactional
    def run(tx: Transaction):
        snap = pref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(404, "Proposal not found")
        p = snap.to_dict()
        if p.get("recipientId") != who.uid:
            raise HTTPException(403, "This proposal is for someone else")
        check_revision(p.get("revision", 1), body.baseRevision)
        if p.get("status") != "pending":
            raise HTTPException(409, f"Invalid transition {p.get('status')} -> accepted")
        local = datetime.strptime(f"{p['startDate']} {p['scheduledTime']}", "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo(p["zone"]))
        rev = p.get("revision", 1) + 1
        tx.update(pref, {"status": "accepted", "revision": rev, "updatedAt": now_iso()})
        tx.set(
            task_ref,
            {"id": task_ref.id, "circleId": circle_id, "proposalId": proposal_id, "title": p["title"], "recipientId": who.uid, "status": "accepted", "revision": 1},
        )
        tx.set(occ_ref, {"id": occ_ref.id, "taskId": task_ref.id, "scheduledAt": local.isoformat(), "status": "scheduled", "revision": 1})
        result = {"proposalId": proposal_id, "taskId": task_ref.id, "occurrenceIds": [occ_ref.id], "status": "accepted", "revision": rev}
        tx.set(op_ref, {"result": result, "uid": who.uid, "at": now_iso()})
        return result

    return run(db.transaction())


@app.post("/api/v1/circles/{circle_id}/proposals/{proposal_id}/reject")
def reject_proposal(circle_id: str, proposal_id: str, body: RejectIn, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    require_role(m, "diarist")
    pref = circle_ref(circle_id).collection("proposals").document(proposal_id)

    @firestore.transactional
    def run(tx: Transaction):
        snap = pref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(404, "Proposal not found")
        p = snap.to_dict()
        if p.get("recipientId") != who.uid:
            raise HTTPException(403, "This proposal is for someone else")
        check_revision(p.get("revision", 1), body.baseRevision)
        if p.get("status") != "pending":
            raise HTTPException(409, f"Invalid transition {p.get('status')} -> rejected")
        rev = p.get("revision", 1) + 1
        tx.update(pref, {"status": "rejected", "revision": rev, "updatedAt": now_iso()})
        return {"proposalId": proposal_id, "status": "rejected", "revision": rev}

    return run(db.transaction())


ALLOWED = {
    "acknowledge": {"scheduled", "snoozed"},
    "snooze": {"scheduled", "acknowledged", "snoozed"},
    "done": {"scheduled", "acknowledged", "snoozed"},
}


@app.patch("/api/v1/circles/{circle_id}/occurrences/{occurrence_id}")
def update_occurrence(circle_id: str, occurrence_id: str, body: OccurrencePatch, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    require_role(m, "diarist")
    if (prev := _replay(body.operationId)) is not None:
        return prev
    c = circle_ref(circle_id)
    oref = c.collection("occurrences").document(occurrence_id)
    op_ref = db.collection("operations").document(body.operationId)

    @firestore.transactional
    def run(tx: Transaction):
        snap = oref.get(transaction=tx)
        if not snap.exists:
            raise HTTPException(404, "Occurrence not found")
        o = snap.to_dict()
        task = c.collection("tasks").document(o["taskId"]).get(transaction=tx)
        if not task.exists or (task.to_dict() or {}).get("recipientId") != who.uid:
            raise HTTPException(403, "This occurrence is for someone else")
        check_revision(o.get("revision", 1), body.baseRevision)
        status = o.get("status", "scheduled")
        now = now_iso()
        update: dict = {"revision": o.get("revision", 1) + 1}
        if body.action == "undo":
            if not o.get("previousStatus"):
                raise HTTPException(409, "Invalid transition: nothing to undo")
            update.update({"status": o["previousStatus"], "previousStatus": firestore.DELETE_FIELD})
        else:
            if status not in ALLOWED[body.action]:
                raise HTTPException(409, f"Invalid transition {status} -> {body.action}")
            new = {"acknowledge": "acknowledged", "snooze": "snoozed", "done": "done"}[body.action]
            update.update({"status": new, "previousStatus": status})
            if new == "acknowledged":
                update["acknowledgedAt"] = now
            if new == "done":
                update["doneAt"] = now
            if new == "snoozed":
                update["snoozeUntil"] = (datetime.now(timezone.utc) + timedelta(minutes=body.snoozeMinutes or 30)).isoformat()
        tx.update(oref, update)
        result = {"id": occurrence_id, "status": update["status"], "revision": update["revision"]}
        tx.set(op_ref, {"result": result, "uid": who.uid, "at": now})
        return result

    return run(db.transaction())


@app.put("/api/v1/circles/{circle_id}/preferences/{recipient_id}")
def put_preference(circle_id: str, recipient_id: str, body: PreferenceIn, who: Caller = Depends(caller)):
    m = member(circle_id, who.uid)
    if not (m["role"] == "contributor" or (m["role"] == "diarist" and who.uid == recipient_id)):
        raise HTTPException(403, "Not allowed to change these check-ins")
    require_diarist_recipient(circle_id, recipient_id)
    for t in (body.quietHours.start, body.quietHours.end):
        if not TIME_RE.match(t):
            raise HTTPException(422, "quietHours must be HH:MM (24h)")
    if body.mode == "fixed" and not body.times:
        raise HTTPException(422, "times are required for fixed mode")
    if body.mode == "interval" and not body.intervalMinutes:
        raise HTTPException(422, "intervalMinutes is required for interval mode")
    ref = circle_ref(circle_id).collection("preferences").document(recipient_id)

    @firestore.transactional
    def run(tx: Transaction):
        snap = ref.get(transaction=tx)
        current = (snap.to_dict() or {}).get("revision", 0) if snap.exists else 0
        check_revision(current, body.baseRevision)
        doc = {
            "id": recipient_id,
            "recipientId": recipient_id,
            "mode": body.mode,
            "times": sorted(body.times or []),
            "intervalMinutes": body.intervalMinutes if body.mode == "interval" else None,
            "zone": body.zone,
            "quietHours": body.quietHours.model_dump(),
            "enabled": body.enabled,
            "revision": current + 1,
            "updatedBy": who.uid,
            "updatedAt": now_iso(),
        }
        tx.set(ref, doc)
        return doc

    d = run(db.transaction())
    return {"id": recipient_id, "revision": d["revision"], "enabled": d["enabled"]}
