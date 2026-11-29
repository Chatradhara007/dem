import json
import os
from functools import lru_cache

import firebase_admin
from dotenv import load_dotenv
from firebase_admin import credentials, firestore

load_dotenv()


class Settings:
    def __init__(self) -> None:
        self.firebase_project_id: str = os.getenv("FIREBASE_PROJECT_ID", "storyforge-f5304")
        self.firebase_credentials_path: str = os.getenv("FIREBASE_CREDENTIALS_PATH", "serviceAccountKey.json")
        self.firebase_credentials_json: str = os.getenv("FIREBASE_CREDENTIALS_JSON", "")
        raw_origins = os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,https://storyforge-f5304.web.app,https://storyforge-f5304.firebaseapp.com",
        )
        self.allowed_origins: list[str] = [o.strip() for o in raw_origins.split(",") if o.strip()]
        self.app_check_enforce: bool = os.getenv("APP_CHECK_ENFORCE", "true").lower() == "true"
        self.demo_admin_key: str = os.getenv("DEMO_ADMIN_KEY", "")


@lru_cache
def get_settings() -> Settings:
    return Settings()


def init_firebase() -> None:
    if firebase_admin._apps:
        return
    settings = get_settings()
    if settings.firebase_credentials_json:
        cred = credentials.Certificate(json.loads(settings.firebase_credentials_json))
        firebase_admin.initialize_app(cred, {"projectId": settings.firebase_project_id})
    elif os.path.exists(settings.firebase_credentials_path):
        cred = credentials.Certificate(settings.firebase_credentials_path)
        firebase_admin.initialize_app(cred, {"projectId": settings.firebase_project_id})
    else:
        # Falls back to Application Default Credentials on Google Cloud Run
        firebase_admin.initialize_app(options={"projectId": settings.firebase_project_id})


def get_db():
    init_firebase()
    return firestore.client()