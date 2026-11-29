from typing import Literal, Optional
from pydantic import BaseModel, Field, model_validator


class MemoryCreate(BaseModel):
    recipientId: str = Field(min_length=1)
    category: Literal["person", "place", "routine", "family"] = "family"
    value: str = Field(min_length=1, max_length=1000)
    source: str = Field(min_length=1, max_length=300)
    photoUrl: Optional[str] = None


class MemoryUpdate(BaseModel):
    approvalStatus: Literal["approved", "rejected", "revised", "revoked"]
    baseRevision: int = Field(ge=1)
    value: Optional[str] = Field(default=None, min_length=1, max_length=1000)


class ProposalCreate(BaseModel):
    recipientId: str = Field(min_length=1)
    title: str = Field(min_length=1, max_length=200)
    startDate: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    # Enforces explicit HH:mm (24h); rejects vague/unresolved strings like "after lunch"
    scheduledTime: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    zone: str = Field(default="Asia/Kolkata", min_length=3)
    source: str = Field(min_length=1, max_length=500)


class ProposalAccept(BaseModel):
    operationId: str = Field(min_length=1, max_length=128)
    taskId: str = Field(min_length=1, max_length=128)
    occurrenceId: str = Field(min_length=1, max_length=128)
    scheduledAtIso: str = Field(min_length=10)
    baseRevision: int = Field(ge=1)


class ProposalReject(BaseModel):
    baseRevision: int = Field(ge=1)


class OccurrenceUpdate(BaseModel):
    status: Literal["scheduled", "acknowledged", "snoozed", "done"]
    baseRevision: int = Field(ge=1)
    acknowledgedAt: Optional[str] = None
    doneAt: Optional[str] = None
    snoozeUntil: Optional[str] = None


class QuietHours(BaseModel):
    start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


class PreferencesUpsert(BaseModel):
    mode: Literal["fixed", "interval"] = "fixed"
    times: Optional[list[str]] = None
    intervalMinutes: Optional[int] = Field(default=None, ge=15, le=720)
    zone: str = Field(default="Asia/Kolkata", min_length=3)
    quietHours: QuietHours
    enabled: bool = True
    baseRevision: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_schedule_mode(self) -> "PreferencesUpsert":
        if self.mode == "fixed" and (not self.times or len(self.times) == 0):
            raise ValueError("times must be provided when mode is 'fixed'")
        if self.mode == "interval" and self.intervalMinutes is None:
            raise ValueError("intervalMinutes must be provided when mode is 'interval'")
        return self