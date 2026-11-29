from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import demo, memories, plans, preferences

settings = get_settings()

app = FastAPI(title="Anchor Shared Coordination API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/healthz")
@app.get("/health")
def healthz():
    return {"status": "ok"}


app.include_router(memories.router)
app.include_router(plans.router)
app.include_router(preferences.router)
app.include_router(demo.router)