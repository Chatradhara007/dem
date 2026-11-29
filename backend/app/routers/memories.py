import uuid

from fastapi import APIRouter, Depends
from google.cloud import firestore as gcf

from app.config import get_db
from app.firestore_tx import update_memory_tx
from app.models import MemoryCreate, MemoryUpdate
from app.security import require_role

router = APIRouter(prefix="/api/v1/circles/{circle_id}/memories", tags=["memories"])


@router.post("")
def propose_memory(
    circle_id: str,
    payload: MemoryCreate,
    caller: dict = Depends(require_role({"contributor"})),
    db=Depends(get_db),
):
    mem_id = f"mem_{uuid.uuid4().hex[:10]}"
    db.document(f"circles/{circle_id}/sharedMemories/{mem_id}").set(
        {
            "id": mem_id,
            "circleId": circle_id,
            "authorId": caller["uid"],
            "authorName": caller["displayName"],
            "recipientId": payload.recipientId,
            "category": payload.category,
            "value": payload.value,
            "source": payload.source,
            "photoUrl": payload.photoUrl,
            "approvalStatus": "proposed",
            "revision": 1,
            "updatedAt": gcf.SERVER_TIMESTAMP,
        }
    )
    return {"id": mem_id, "approvalStatus": "proposed", "revision": 1}


@router.patch("/{memory_id}")
def update_memory(
    circle_id: str,
    memory_id: str,
    payload: MemoryUpdate,
    caller: dict = Depends(require_role({"diarist", "contributor"})),
    db=Depends(get_db),
):
    return update_memory_tx(db, circle_id, memory_id, payload, caller["role"])