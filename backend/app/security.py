from typing import Optional

from fastapi import Depends, Header, HTTPException
from firebase_admin import app_check, auth as fb_auth

from app.config import get_db, get_settings, init_firebase


def verify_app_check(
    x_firebase_appcheck: Optional[str] = Header(default=None, alias="X-Firebase-AppCheck"),
) -> None:
    settings = get_settings()
    if not settings.app_check_enforce:
        return
    if not x_firebase_appcheck:
        raise HTTPException(status_code=401, detail="Missing X-Firebase-AppCheck header")
    try:
        init_firebase()
        app_check.verify_token(x_firebase_appcheck)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid App Check token")


def verify_firebase_auth(
    authorization: Optional[str] = Header(default=None),
    _: None = Depends(verify_app_check),
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Authorization Bearer token")
    token = authorization.split(" ", 1)[1].strip()
    try:
        init_firebase()
        return fb_auth.verify_id_token(token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Firebase Auth ID token")


def require_role(allowed_roles: set[str]):
    def _dependency(
        circle_id: str,
        user: dict = Depends(verify_firebase_auth),
        db=Depends(get_db),
    ) -> dict:
        member_snap = db.document(f"circles/{circle_id}/members/{user['uid']}").get()
        if not member_snap.exists:
            raise HTTPException(status_code=403, detail="Not a member of this circle")
        member = member_snap.to_dict() or {}
        role = member.get("role")
        if role not in allowed_roles:
            raise HTTPException(status_code=403, detail="Insufficient role for this action")
        return {
            "uid": user["uid"],
            "role": role,
            "displayName": member.get("displayName", ""),
            "circle_id": circle_id,
        }

    return _dependency


def require_demo_admin(
    x_demo_admin_key: Optional[str] = Header(default=None, alias="X-Demo-Admin-Key"),
) -> None:
    settings = get_settings()
    if not settings.demo_admin_key or x_demo_admin_key != settings.demo_admin_key:
        raise HTTPException(status_code=403, detail="Invalid or disabled demo admin key")