"""RMG-80: integration tests for saving questionnaire answers."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import plot_api.auth as auth
import plot_api.questionnaire as questionnaire
from plot_api.main import app
from plot_api.models import Base, UserQuestionnaire


@pytest.fixture
def api(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    monkeypatch.setattr(auth, "SessionLocal", sessions)
    monkeypatch.setattr(questionnaire, "SessionLocal", sessions)
    with TestClient(app) as client:
        yield client, sessions
    engine.dispose()


def log_in(client, email="first@example.com"):
    payload = {"email": email, "password": "ExamplePassword123!"}
    assert client.post("/auth/register", json=payload).status_code == 201
    result = client.post("/auth/login", json=payload)
    assert result.status_code == 200
    return {"Authorization": f"Bearer {result.json()['access_token']}"}


ANSWERS = {
    "categories": ["sport", "education"],
    "difficulty": "easy",
}
URL = "/users/me/questionnaire"


def test_save_then_get_questionnaire(api):
    client, sessions = api
    headers = log_in(client)
    response = client.put(URL, json={"answers": ANSWERS}, headers=headers)
    assert response.status_code == 200
    assert response.json()["answers"] == ANSWERS
    assert response.json()["updated_at"].endswith("+00:00") or response.json()["updated_at"].endswith("Z")
    saved = client.get(URL, headers=headers)
    assert saved.status_code == 200
    assert saved.json()["answers"] == ANSWERS
    with sessions() as db:
        assert db.get(UserQuestionnaire, 1) is not None


def test_saving_twice_updates_instead_of_creating_duplicate(api):
    client, sessions = api
    headers = log_in(client)
    assert client.put(URL, json={"answers": ANSWERS}, headers=headers).status_code == 200
    new = {"categories": ["creativity"], "difficulty": "hard"}
    assert client.put(URL, json={"answers": new}, headers=headers).status_code == 200
    assert client.get(URL, headers=headers).json()["answers"] == new
    with sessions() as db:
        assert len(db.scalars(select(UserQuestionnaire)).all()) == 1


@pytest.mark.parametrize("method", ["get", "put"])
def test_authorization_required(api, method):
    client, _ = api
    result = getattr(client, method)(
        URL,
        **({"json": {"answers": ANSWERS}} if method == "put" else {}),
    )
    assert result.status_code == 401


def test_users_only_access_own_questionnaire(api):
    client, sessions = api
    first = log_in(client, "first@example.com")
    second = log_in(client, "second@example.com")
    assert client.put(URL, json={"answers": ANSWERS}, headers=first).status_code == 200
    assert client.get(URL, headers=second).status_code == 404
    second_answers = {"categories": ["household"]}
    assert client.put(URL, json={"answers": second_answers}, headers=second).status_code == 200
    assert client.get(URL, headers=first).json()["answers"] == ANSWERS
    assert client.get(URL, headers=second).json()["answers"] == second_answers
    with sessions() as db:
        assert len(db.scalars(select(UserQuestionnaire)).all()) == 2


@pytest.mark.parametrize("answers", [{}, [], "hello", {"": "bad"}])
def test_invalid_answers_rejected(api, answers):
    client, _ = api
    headers = log_in(client)
    result = client.put(URL, json={"answers": answers}, headers=headers)
    assert result.status_code == 422


def test_answers_remain_available_with_new_client(api):
    client, _ = api
    headers = log_in(client)
    assert client.put(URL, json={"answers": ANSWERS}, headers=headers).status_code == 200
    with TestClient(app) as another_client:
        response = another_client.get(URL, headers=headers)
    assert response.status_code == 200
    assert response.json()["answers"] == ANSWERS
