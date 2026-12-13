"""RMG-81: personalized mission selection from saved questionnaire preferences."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import plot_api.auth as auth
import plot_api.missions as missions
import plot_api.questionnaire as questionnaire
from plot_api.main import app
from plot_api.models import Base, UserMission


@pytest.fixture
def api(tmp_path, monkeypatch):
    """Use a new SQLite database so tests do not modify backend/plot.db."""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    monkeypatch.setattr(auth, "SessionLocal", sessions)
    monkeypatch.setattr(questionnaire, "SessionLocal", sessions)
    monkeypatch.setattr(missions, "SessionLocal", sessions)
    with TestClient(app) as client:
        yield client, sessions
    engine.dispose()


def register_and_login(client, email="user@example.com"):
    credentials = {"email": email, "password": "StrongPassword123!"}
    assert client.post("/auth/register", json=credentials).status_code == 201
    response = client.post("/auth/login", json=credentials)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def save_answers(client, headers, answers):
    response = client.put(
        "/users/me/questionnaire",
        json={"answers": answers},
        headers=headers,
    )
    assert response.status_code == 200


def test_personalized_requires_authorization(api):
    client, _ = api
    assert client.get("/missions/personalized").status_code == 401


def test_personalized_requires_questionnaire(api):
    client, _ = api
    headers = register_and_login(client)
    response = client.get("/missions/personalized", headers=headers)
    assert response.status_code == 404
    assert response.json()["detail"] == "Questionnaire not completed"


def test_personalized_matches_category_and_difficulty(api):
    client, _ = api
    headers = register_and_login(client)
    save_answers(
        client, headers, {"categories": ["sport", "education"], "difficulty": "easy"}
    )
    for _ in range(10):
        response = client.get("/missions/personalized", headers=headers)
        assert response.status_code == 200
        assert response.json()["category"] in {"sport", "education"}
        assert response.json()["difficulty"] == "easy"
        known = [mission.model_dump() for mission in missions.MISSIONS]
        assert response.json() in known


def test_personalized_allows_only_categories(api):
    client, _ = api
    headers = register_and_login(client)
    save_answers(client, headers, {"categories": ["creativity"]})
    response = client.get("/missions/personalized", headers=headers)
    assert response.status_code == 200
    assert response.json()["category"] == "creativity"


def test_personalized_allows_only_difficulty(api):
    client, _ = api
    headers = register_and_login(client)
    save_answers(client, headers, {"difficulty": "hard"})
    response = client.get("/missions/personalized", headers=headers)
    assert response.status_code == 200
    assert response.json()["difficulty"] == "hard"


def test_personalized_returns_404_if_no_matches(api):
    client, _ = api
    headers = register_and_login(client)
    save_answers(client, headers, {"categories": ["good_deeds"], "difficulty": "hard"})
    response = client.get("/missions/personalized", headers=headers)
    assert response.status_code == 404
    assert response.json()["detail"] == "No matching missions available"


@pytest.mark.parametrize(
    "answers",
    [
        {"favorite_music": "jazz"},
        {"categories": []},
        {"categories": ["unknown"]},
        {"categories": "sport"},
        {"difficulty": "extreme"},
    ],
)
def test_personalized_rejects_invalid_or_missing_preferences(api, answers):
    client, _ = api
    headers = register_and_login(client)
    save_answers(client, headers, answers)
    assert client.get("/missions/personalized", headers=headers).status_code == 422


def test_users_get_own_personalized_results(api):
    client, _ = api
    sport = register_and_login(client, "sport@example.com")
    art = register_and_login(client, "art@example.com")
    save_answers(client, sport, {"categories": ["sport"]})
    save_answers(client, art, {"categories": ["creativity"]})
    sport_result = client.get("/missions/personalized", headers=sport)
    art_result = client.get("/missions/personalized", headers=art)
    assert sport_result.status_code == art_result.status_code == 200
    assert sport_result.json()["category"] == "sport"
    assert art_result.json()["category"] == "creativity"


def test_selection_does_not_start_mission_or_award_xp(api):
    client, sessions = api
    headers = register_and_login(client)
    save_answers(client, headers, {"categories": ["sport"]})
    assert client.get("/missions/personalized", headers=headers).status_code == 200
    with sessions() as db:
        assert db.scalars(select(UserMission)).all() == []


def test_existing_random_mission_works_without_questionnaire(api):
    client, _ = api
    headers = register_and_login(client)
    assert client.get("/missions/random", headers=headers).status_code == 200


def test_selection_uses_only_matching_pool(api, monkeypatch):
    client, _ = api
    headers = register_and_login(client)
    save_answers(client, headers, {"categories": ["sport"], "difficulty": "easy"})

    def choose(items):
        assert items
        assert all(m.category == "sport" and m.difficulty == "easy" for m in items)
        return items[0]

    monkeypatch.setattr(missions.random, "choice", choose)
    result = client.get("/missions/personalized", headers=headers)
    assert result.status_code == 200
    assert result.json()["id"] == 2
