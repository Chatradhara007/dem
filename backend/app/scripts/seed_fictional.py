import os

from firebase_admin import auth as fb_auth

from app.config import get_db, init_firebase
from app.routers.demo import ANYA_EMAIL, RAMA_EMAIL, reset_demo_circle


def ensure_user(email: str, password: str, display_name: str) -> str:
    try:
        user = fb_auth.get_user_by_email(email)
        return user.uid
    except fb_auth.UserNotFoundError:
        user = fb_auth.create_user(
            email=email,
            password=password,
            display_name=display_name,
        )
        return user.uid


def main() -> None:
    init_firebase()
    demo_password = os.getenv("DEMO_USER_PASSWORD", "AnchorDemo2026!")
    rama_uid = ensure_user(RAMA_EMAIL, demo_password, "Rama")
    anya_uid = ensure_user(ANYA_EMAIL, demo_password, "Anya")
    result = reset_demo_circle(db=get_db())
    print(f"Seeded demo circle: {result} (Rama={rama_uid}, Anya={anya_uid})")


if __name__ == "__main__":
    main()