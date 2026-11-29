from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import auth as fb_auth
from google.cloud import firestore as gcf

from app.config import get_db
from app.security import require_demo_admin

router = APIRouter(tags=["demo"])

CIRCLE_ID = "demo-circle-1"
RAMA_EMAIL = "rama@anchor-demo.test"
ANYA_EMAIL = "anya@anchor-demo.test"


def _delete_collection(db, path: str) -> None:
    for doc in db.collection(path).stream():
        doc.reference.delete()


@router.post("/api/v1/demo/reset", dependencies=[Depends(require_demo_admin)])
@router.post("/demo/reset", dependencies=[Depends(require_demo_admin)])
def reset_demo_circle(db=Depends(get_db)):
    try:
        rama_uid = fb_auth.get_user_by_email(RAMA_EMAIL).uid
        anya_uid = fb_auth.get_user_by_email(ANYA_EMAIL).uid
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Demo Auth users missing; run seed_fictional.py first ({exc})",
        )

    for sub in ("tasks", "occurrences", "operations", "proposals", "sharedMemories", "preferences"):
        _delete_collection(db, f"circles/{CIRCLE_ID}/{sub}")

    now = gcf.SERVER_TIMESTAMP
    db.document(f"circles/{CIRCLE_ID}").set({"name": "Rama's Circle", "updatedAt": now})
    db.document(f"circles/{CIRCLE_ID}/members/{rama_uid}").set(
        {"role": "diarist", "displayName": "Rama"}
    )
    db.document(f"circles/{CIRCLE_ID}/members/{anya_uid}").set(
        {"role": "contributor", "displayName": "Anya"}
    )
    db.document(f"circles/{CIRCLE_ID}/sharedMemories/mem_anya_1").set(
        {
            "id": "mem_anya_1",
            "circleId": CIRCLE_ID,
            "authorId": anya_uid,
            "authorName": "Anya",
            "recipientId": rama_uid,
            "category": "person",
            "value": "Anya is your granddaughter. She lives in Pune. Shared memory: planting jasmine on the balcony.",
            "source": "Anya added this family memory",
            "photoUrl": None,
            "approvalStatus": "approved",
            "revision": 1,
            "updatedAt": now,
        }
    )
    db.document(f"circles/{CIRCLE_ID}/preferences/{rama_uid}").set(
        {
            "id": rama_uid,
            "recipientId": rama_uid,
            "mode": "fixed",
            "times": ["08:30", "13:00", "17:30"],
            "intervalMinutes": None,
            "zone": "Asia/Kolkata",
            "quietHours": {"start": "21:30", "end": "07:30"},
            "enabled": True,
            "revision": 1,
            "updatedAt": now,
        }
    )
    db.document(f"circles/{CIRCLE_ID}/proposals/prop_demo_visit_1").set(
        {
            "id": "prop_demo_visit_1",
            "circleId": CIRCLE_ID,
            "authorId": anya_uid,
            "recipientId": rama_uid,
            "title": "Anya visits after lunch",
            "startDate": "2026-11-30",
            "scheduledTime": "14:00",
            "zone": "Asia/Kolkata",
            "source": "I might visit Sunday after lunch. Confirmed for 2:00 PM.",
            "status": "pending",
            "revision": 1,
            "updatedAt": now,
        }
    )

    return {
        "status": "reset",
        "circleId": CIRCLE_ID,
        "ramaUid": rama_uid,
        "anyaUid": anya_uid,
        "proposalId": "prop_demo_visit_1",
    }