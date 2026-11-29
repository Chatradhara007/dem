import copy
import pytest
from fastapi.testclient import TestClient

from app.config import get_db
from app.main import app
from app.security import verify_firebase_auth


# ---------- Lightweight In-Memory Firestore Fake ----------
class FakeSnapshot:
    def __init__(self, data):
        self._data = copy.deepcopy(data)

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self):
        return copy.deepcopy(self._data)


class FakeDocRef:
    def __init__(self, store: dict, path: str):
        self._store = store
        self.path = path

    def get(self, transaction=None) -> FakeSnapshot:
        return FakeSnapshot(self._store.get(self.path))

    def set(self, data: dict) -> None:
        self._store[self.path] = copy.deepcopy(data)

    def update(self, updates: dict) -> None:
        self._store[self.path].update(copy.deepcopy(updates))


class FakeTransaction:
    def set(self, ref: FakeDocRef, data: dict) -> None:
        ref.set(data)

    def update(self, ref: FakeDocRef, updates: dict) -> None:
        ref.update(updates)


class FakeFirestore:
    def __init__(self):
        self.store: dict[str, dict] = {}

    def document(self, path: str) -> FakeDocRef:
        return FakeDocRef(self.store, path)

    def run_test_transaction(self, fn):
        return fn(FakeTransaction())


# ---------- Fixtures ----------
@pytest.fixture
def fake_db():
    db = FakeFirestore()
    db.store["circles/demo-circle-1/members/uid_rama"] = {
        "role": "diarist",
        "displayName": "Rama",
    }
    db.store["circles/demo-circle-1/members/uid_anya"] = {
        "role": "contributor",
        "displayName": "Anya",
    }
    db.store["circles/demo-circle-1/proposals/prop_demo_visit_1"] = {
        "id": "prop_demo_visit_1",
        "circleId": "demo-circle-1",
        "authorId": "uid_anya",
        "recipientId": "uid_rama",
        "title": "Anya visits after lunch",
        "startDate": "2026-11-30",
        "scheduledTime": "14:00",
        "zone": "Asia/Kolkata",
        "source": "Confirmed for 2:00 PM",
        "status": "pending",
        "revision": 1,
    }
    return db


def make_client(fake_db: FakeFirestore, uid: str) -> TestClient:
    app.dependency_overrides[get_db] = lambda: fake_db
    app.dependency_overrides[verify_firebase_auth] = lambda: {"uid": uid}
    return TestClient(app)


# ---------- Tests ----------
def test_healthz():
    client = TestClient(app)
    res = client.get("/healthz")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_unrelated_account_gets_403(fake_db):
    client = make_client(fake_db, "uid_stranger")
    res = client.post(
        "/api/v1/circles/demo-circle-1/memories",
        json={
            "recipientId": "uid_rama",
            "category": "family",
            "value": "Unauthorized note",
            "source": "Stranger",
        },
    )
    assert res.status_code == 403


def test_contributor_proposes_and_diarist_approves_memory_with_conflict_guard(fake_db):
    anya = make_client(fake_db, "uid_anya")
    create_res = anya.post(
        "/api/v1/circles/demo-circle-1/memories",
        json={
            "recipientId": "uid_rama",
            "category": "person",
            "value": "Anya planted jasmine on the balcony.",
            "source": "Anya added this family memory",
        },
    )
    assert create_res.status_code == 200
    mem_id = create_res.json()["id"]

    # Rama approves with matching baseRevision=1
    rama = make_client(fake_db, "uid_rama")
    approve_res = rama.patch(
        f"/api/v1/circles/demo-circle-1/memories/{mem_id}",
        json={"approvalStatus": "approved", "baseRevision": 1},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["approvalStatus"] == "approved"
    assert approve_res.json()["revision"] == 2

    # Stale baseRevision=1 returns 409 Conflict
    stale_res = rama.patch(
        f"/api/v1/circles/demo-circle-1/memories/{mem_id}",
        json={"approvalStatus": "rejected", "baseRevision": 1},
    )
    assert stale_res.status_code == 409


def test_unresolved_proposal_time_rejected(fake_db):
    anya = make_client(fake_db, "uid_anya")
    res = anya.post(
        "/api/v1/circles/demo-circle-1/proposals",
        json={
            "recipientId": "uid_rama",
            "title": "Anya visits",
            "startDate": "2026-11-30",
            "scheduledTime": "after lunch",
            "zone": "Asia/Kolkata",
            "source": "I might visit after lunch",
        },
    )
    assert res.status_code == 422


def test_accept_proposal_idempotency_conflict_and_done_undo(fake_db):
    rama = make_client(fake_db, "uid_rama")
    accept_body = {
        "operationId": "op_accept_visit_1",
        "taskId": "task_visit_1",
        "occurrenceId": "occ_visit_1",
        "scheduledAtIso": "2026-11-30T14:00:00+05:30",
        "baseRevision": 1,
    }

    # First accept commits atomically
    r1 = rama.post("/api/v1/circles/demo-circle-1/proposals/prop_demo_visit_1/accept", json=accept_body)
    assert r1.status_code == 200
    assert r1.json()["status"] == "committed"
    assert r1.json()["occurrenceId"] == "occ_visit_1"
    assert "circles/demo-circle-1/tasks/task_visit_1" in fake_db.store
    assert "circles/demo-circle-1/occurrences/occ_visit_1" in fake_db.store

    # Retry with identical operationId returns 200 already_committed (no duplicates)
    r2 = rama.post("/api/v1/circles/demo-circle-1/proposals/prop_demo_visit_1/accept", json=accept_body)
    assert r2.status_code == 200
    assert r2.json()["status"] == "already_committed"
    assert r2.json()["occurrenceId"] == "occ_visit_1"

    # New operationId with stale baseRevision=1 returns 409 Conflict
    stale_body = {**accept_body, "operationId": "op_accept_visit_2"}
    r3 = rama.post("/api/v1/circles/demo-circle-1/proposals/prop_demo_visit_1/accept", json=stale_body)
    assert r3.status_code == 409

    # Mark Done (rev 1 -> 2)
    done_res = rama.patch(
        "/api/v1/circles/demo-circle-1/occurrences/occ_visit_1",
        json={"status": "done", "doneAt": "2026-11-30T14:05:00+05:30", "baseRevision": 1},
    )
    assert done_res.status_code == 200
    assert done_res.json()["status"] == "done"
    assert done_res.json()["revision"] == 2

    # Undo back to scheduled (rev 2 -> 3)
    undo_res = rama.patch(
        "/api/v1/circles/demo-circle-1/occurrences/occ_visit_1",
        json={"status": "scheduled", "doneAt": None, "baseRevision": 2},
    )
    assert undo_res.status_code == 200
    assert undo_res.json()["status"] == "scheduled"
    assert undo_res.json()["revision"] == 3