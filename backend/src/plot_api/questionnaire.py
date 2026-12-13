"""RMG-80: save and retrieve the signed-in user's questionnaire."""

import json
import time
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, JsonValue, field_validator
from sqlalchemy.dialects.sqlite import insert

from plot_api.auth import get_current_user
from plot_api.models import SessionLocal, User, UserQuestionnaire

router = APIRouter(prefix="/users/me", tags=["Questionnaire"])


class QuestionnaireRequest(BaseModel):
    """Answers are flexible until the Angular questionnaire is finalized."""

    answers: dict[str, JsonValue] = Field(min_length=1)

    @field_validator("answers")
    @classmethod
    def validate_answers(cls, answers: dict[str, JsonValue]) -> dict[str, JsonValue]:
        if any(not key.strip() for key in answers):
            raise ValueError("Question names must not be blank")
        if len(json.dumps(answers, ensure_ascii=False).encode("utf-8")) > 16_384:
            raise ValueError("Questionnaire is too large (maximum 16 KiB)")
        return answers


class QuestionnaireResponse(BaseModel):
    answers: dict[str, JsonValue]
    updated_at: datetime


def to_response(row: UserQuestionnaire) -> QuestionnaireResponse:
    return QuestionnaireResponse(
        answers=json.loads(row.answers_json),
        updated_at=datetime.fromtimestamp(row.updated_at, tz=timezone.utc),
    )


@router.put("/questionnaire", response_model=QuestionnaireResponse)
def save_questionnaire(
    payload: QuestionnaireRequest,
    current_user: Annotated[User, Depends(get_current_user)],
) -> QuestionnaireResponse:
    """Create or replace only the current user's questionnaire."""
    answers_json = json.dumps(payload.answers, ensure_ascii=False)
    timestamp = int(time.time())
    with SessionLocal() as db:
        stmt = insert(UserQuestionnaire).values(
            user_id=current_user.id,
            answers_json=answers_json,
            updated_at=timestamp,
        )
        db.execute(
            stmt.on_conflict_do_update(
                index_elements=[UserQuestionnaire.user_id],
                set_={
                    "answers_json": answers_json,
                    "updated_at": timestamp,
                },
            )
        )
        db.commit()
        row = db.get(UserQuestionnaire, current_user.id)
        return to_response(row)


@router.get("/questionnaire", response_model=QuestionnaireResponse)
def get_questionnaire(
    current_user: Annotated[User, Depends(get_current_user)],
) -> QuestionnaireResponse:
    """Return the current user's saved answers, if available."""
    with SessionLocal() as db:
        row = db.get(UserQuestionnaire, current_user.id)
        if row is None:
            raise HTTPException(status_code=404, detail="Questionnaire not completed")
        return to_response(row)
