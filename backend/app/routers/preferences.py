from fastapi import APIRouter, Depends

from app.config import get_db
from app.firestore_tx import upsert_preferences_tx
from app.models import PreferencesUpsert
from app.security import require_role

router = APIRouter(prefix="/api/v1/circles/{circle_id}/preferences", tags=["preferences"])


@router.put("/{recipient_id}")
def set_preferences(
    circle_id: str,
    recipient_id: str,
    payload: PreferencesUpsert,
    caller: dict = Depends(require_role({"diarist", "contributor"})),
    db=Depends(get_db),
):
    return upsert_preferences_tx(db, circle_id, recipient_id, payload)