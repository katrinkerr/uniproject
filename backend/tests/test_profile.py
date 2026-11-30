"""RMG-60: profile API tests against a separate temporary SQLite DB."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import plot_api.auth as auth
import plot_api.profile as profile
import plot_api.user_missions as user_missions
from plot_api.main import app
from plot_api.models import Base, User, UserMission


@pytest.fixture
def api(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine)

    monkeypatch.setattr(auth, "SessionLocal", test_session)
    monkeypatch.setattr(user_missions, "SessionLocal", test_session)
    monkeypatch.setattr(profile, "SessionLocal", test_session)

    with TestClient(app) as client:
        yield client, test_session
    engine.dispose()


def sign_in(client: TestClient, email: str = "profile@example.com") -> dict:
    credentials = {"email": email, "password": "StrongPassword123!"}
    assert client.post("/auth/register", json=credentials).status_code == 201
    response = client.post("/auth/login", json=credentials)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def finish_mission(client: TestClient, headers: dict, mission_id: int) -> int:
    started = client.post(
        "/users/me/missions", json={"mission_id": mission_id}, headers=headers
    )
    assert started.status_code == 201
    attempt_id = started.json()["id"]
    completed = client.post(
        f"/users/me/missions/{attempt_id}/complete", headers=headers
    )
    assert completed.status_code == 200
    return attempt_id


def test_profile_requires_login(api):
    client, _ = api
    assert client.get("/users/me").status_code == 401
    assert client.get(
        "/users/me", headers={"Authorization": "Bearer invalid"}
    ).status_code == 401


def test_new_user_has_empty_profile_stats(api):
    client, _ = api
    headers = sign_in(client)
    response = client.get("/users/me", headers=headers)
    assert response.status_code == 200
    data = response.json()
    assert data["email"] == "profile@example.com"
    assert data["display_name"] is None
    assert data["nickname"] is None
    assert data["avatar_id"] is None
    assert data["stats"]["completed_missions"] == 0
    assert data["stats"]["total_xp"] == 0
    assert data["stats"]["level"] == 1
    assert data["stats"]["streak_days"] == 0
    assert data["recent_completed_missions"] == []
    assert "password_hash" not in data


def test_profile_reads_saved_name_and_nickname(api):
    client, sessions = api
    headers = sign_in(client)
    with sessions() as db:
        user = db.scalar(select(User).where(User.email == "profile@example.com"))
        user.display_name = "Андрій"
        user.nickname = "yuko"
        user.avatar_id = "cat_blue"
        db.commit()
    response = client.get("/users/me", headers=headers)
    assert response.status_code == 200
    assert response.json()["display_name"] == "Андрій"
    assert response.json()["nickname"] == "yuko"
    assert response.json()["avatar_id"] == "cat_blue"


def test_completed_mission_updates_profile_statistics(api):
    client, _ = api
    headers = sign_in(client)
    attempt_id = finish_mission(client, headers, 2)
    assert client.post(
        "/users/me/missions", json={"mission_id": 1}, headers=headers
    ).status_code == 201

    response = client.get("/users/me", headers=headers)
    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["completed_missions"] == 1
    assert data["stats"]["active_missions"] == 1
    assert data["stats"]["total_xp"] == 30
    assert data["stats"]["streak_days"] == 1
    assert len(data["recent_completed_missions"]) == 1
    recent = data["recent_completed_missions"][0]
    assert recent["id"] == attempt_id
    assert recent["mission"]["id"] == 2
    assert recent["status"] == "completed"
    assert recent["earned_xp"] == 30
    assert recent["completed_at"] is not None


def test_profile_shows_only_five_latest_completions(api):
    client, _ = api
    headers = sign_in(client)
    ids = [finish_mission(client, headers, mission_id) for mission_id in range(1, 7)]
    response = client.get("/users/me", headers=headers)
    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["completed_missions"] == 6
    assert len(data["recent_completed_missions"]) == 5
    assert [row["id"] for row in data["recent_completed_missions"]] == list(
        reversed(ids[1:])
    )


def test_users_cannot_view_each_others_profiles(api):
    client, _ = api
    owner = sign_in(client, "owner@example.com")
    other = sign_in(client, "other@example.com")
    finish_mission(client, owner, 2)

    a = client.get("/users/me", headers=owner)
    b = client.get("/users/me", headers=other)
    assert a.status_code == 200
    assert b.status_code == 200
    assert a.json()["email"] == "owner@example.com"
    assert b.json()["email"] == "other@example.com"
    assert a.json()["stats"]["completed_missions"] == 1
    assert b.json()["stats"]["completed_missions"] == 0
    assert b.json()["recent_completed_missions"] == []


def test_profile_survives_new_client(api):
    client, _ = api
    headers = sign_in(client)
    finish_mission(client, headers, 2)
    with TestClient(app) as another_client:
        response = another_client.get("/users/me", headers=headers)
    assert response.status_code == 200
    assert response.json()["stats"]["completed_missions"] == 1


def test_xp_awarded_once_and_profile_total_updates(api):
    """XP is awarded on completion, counted once and summed in the profile."""
    client, _ = api
    headers = sign_in(client)

    def total_xp():
        response = client.get("/users/me", headers=headers)
        assert response.status_code == 200
        return response.json()["stats"]["total_xp"]

    assert total_xp() == 0

    first = client.post(
        "/users/me/missions", json={"mission_id": 2}, headers=headers
    )
    assert first.status_code == 201
    assert first.json()["earned_xp"] == 0
    assert total_xp() == 0

    first_url = f"/users/me/missions/{first.json()['id']}/complete"
    completed = client.post(first_url, headers=headers)
    assert completed.status_code == 200
    assert completed.json()["user_mission"]["earned_xp"] == 30
    assert total_xp() == 30

    assert client.post(first_url, headers=headers).status_code == 409
    assert total_xp() == 30

    second = client.post(
        "/users/me/missions", json={"mission_id": 1}, headers=headers
    )
    assert second.status_code == 201
    assert total_xp() == 30

    second_url = f"/users/me/missions/{second.json()['id']}/complete"
    completed = client.post(second_url, headers=headers)
    assert completed.status_code == 200
    assert completed.json()["user_mission"]["earned_xp"] == 50
    assert total_xp() == 80
    profile = client.get("/users/me", headers=headers).json()
    assert profile["stats"]["completed_missions"] == 2


def test_level_and_progress_calculation(api):
    """Check level-up, remaining XP and total XP preservation."""
    client, _ = api
    headers = sign_in(client)

    def get_stats():
        response = client.get("/users/me", headers=headers)
        assert response.status_code == 200
        return response.json()["stats"]

    # New user: level 1, 0 XP.
    stats = get_stats()
    assert stats["total_xp"] == 0
    assert stats["level"] == 1
    assert stats["xp_in_level"] == 0
    assert stats["xp_to_next_level"] == 500

    # Complete 9 missions worth 50 XP each.
    for _ in range(9):
        finish_mission(client, headers, 1)

    stats = get_stats()
    assert stats["total_xp"] == 450
    assert stats["level"] == 1
    assert stats["xp_in_level"] == 450
    assert stats["xp_to_next_level"] == 50

    # 10th mission: reach exactly 500 XP and level up.
    finish_mission(client, headers, 1)

    stats = get_stats()
    assert stats["total_xp"] == 500
    assert stats["level"] == 2
    assert stats["xp_in_level"] == 0
    assert stats["xp_to_next_level"] == 500

    # Another mission: progress on level 2.
    finish_mission(client, headers, 1)

    stats = get_stats()
    assert stats["total_xp"] == 550
    assert stats["level"] == 2
    assert stats["xp_in_level"] == 50
    assert stats["xp_to_next_level"] == 450
    assert stats["completed_missions"] == 11


def test_daily_streak_rules(api, monkeypatch):
    """Check daily streak growth, duplicates and resets."""
    from datetime import date, datetime, timedelta

    from plot_api.user_missions import LOCAL_TZ

    client, sessions = api
    today = date(2026, 11, 30)

    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 11, 30, 12, tzinfo=LOCAL_TZ)
            return fixed.astimezone(tz) if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr(user_missions, "datetime", FrozenDatetime)

    def set_completion_day(attempt_id: int, days_ago: int):
        day = today - timedelta(days=days_ago)
        local_noon = datetime(
            day.year, day.month, day.day, 12, tzinfo=LOCAL_TZ
        )

        with sessions() as db:
            attempt = db.get(UserMission, attempt_id)
            attempt.completed_at = int(local_noon.timestamp())
            db.commit()

    headers = sign_in(client)

    def streak() -> int:
        response = client.get("/users/me", headers=headers)
        assert response.status_code == 200
        return response.json()["stats"]["streak_days"]

    assert streak() == 0

    # First mission today
    first = finish_mission(client, headers, 2)
    set_completion_day(first, 0)
    assert streak() == 1

    # Another mission today must not increase the streak
    second = finish_mission(client, headers, 1)
    set_completion_day(second, 0)
    assert streak() == 1

    # Completed yesterday and today
    set_completion_day(first, 1)
    assert streak() == 2

    # Yesterday was skipped
    set_completion_day(first, 2)
    assert streak() == 1

    # No completion today or yesterday
    set_completion_day(second, 2)
    assert streak() == 0

    # New completion starts a new streak
    third = finish_mission(client, headers, 3)
    set_completion_day(third, 0)
    assert streak() == 1
