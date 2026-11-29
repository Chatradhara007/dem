import uuid

from fastapi import APIRouter, Depends
from google.cloud import firestore as gcf

from app.config import get_db
from app.firestore_tx import accept_proposal_tx, reject_proposal_tx, update_occurrence_tx
from app.models import OccurrenceUpdate, ProposalAccept, ProposalCreate, ProposalReject
from app.security import require_role

router = APIRouter(prefix="/api/v1/circles/{circle_id}", tags=["plans"])


@router.post("/proposals")
def propose_visit(
    circle_id: str,
    payload: ProposalCreate,
    caller: dict = Depends(require_role({"contributor"})),
    db=Depends(get_db),
):
    prop_id = f"prop_{uuid.uuid4().hex[:10]}"
    db.document(f"circles/{circle_id}/proposals/{prop_id}").set(
        {
            "id": prop_id,
            "circleId": circle_id,
            "authorId": caller["uid"],
            "recipientId": payload.recipientId,
            "title": payload.title,
            "startDate": payload.startDate,
            "scheduledTime": payload.scheduledTime,
            "zone": payload.zone,
            "source": payload.source,
            "status": "pending",
            "revision": 1,
            "updatedAt": gcf.SERVER_TIMESTAMP,
        }
    )
    return {"id": prop_id, "status": "pending", "revision": 1}


@router.post("/proposals/{proposal_id}/accept")
def accept_proposal(
    circle_id: str,
    proposal_id: str,
    payload: ProposalAccept,
    caller: dict = Depends(require_role({"diarist"})),
    db=Depends(get_db),
):
    return accept_proposal_tx(db, circle_id, proposal_id, payload)


@router.post("/proposals/{proposal_id}/reject")
def reject_proposal(
    circle_id: str,
    proposal_id: str,
    payload: ProposalReject,
    caller: dict = Depends(require_role({"diarist"})),
    db=Depends(get_db),
):
    return reject_proposal_tx(db, circle_id, proposal_id, payload)


@router.patch("/occurrences/{occurrence_id}")
def update_occurrence(
    circle_id: str,
    occurrence_id: str,
    payload: OccurrenceUpdate,
    caller: dict = Depends(require_role({"diarist"})),
    db=Depends(get_db),
):
    return update_occurrence_tx(db, circle_id, occurrence_id, payload)