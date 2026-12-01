import asyncio
import copy
import os
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "cdoe_test")
os.environ.setdefault("JWT_SECRET", "test-only-secret")

import subject_routes
import syllabus_routes
import syllabus_service
import faculty_assignment_routes
import faculty_assignment_service
import lecture_routes
import lecture_service
import resource_routes
import resource_service
import resource_storage
import question_paper_routes
import question_paper_service
import portal_routes
from auth_core import get_current_user


def _value(document, key):
    value = document
    for part in key.split("."):
        if not isinstance(value, dict):
            return None
        value = value.get(part)
    return value


def _matches(document, query):
    for key, expected in query.items():
        if key == "$or":
            if not any(_matches(document, clause) for clause in expected):
                return False
            continue
        if key == "$and":
            if not all(_matches(document, clause) for clause in expected):
                return False
            continue
        actual = _value(document, key)
        if isinstance(expected, dict):
            if "$in" in expected:
                values = actual if isinstance(actual, list) else [actual]
                if not any(value in expected["$in"] for value in values):
                    return False
            if "$ne" in expected and actual == expected["$ne"]:
                return False
            if "$nin" in expected:
                values = actual if isinstance(actual, list) else [actual]
                if any(value in expected["$nin"] for value in values):
                    return False
            if "$exists" in expected and (actual is not None) != expected["$exists"]:
                return False
            if "$regex" in expected:
                import re
                flags = re.IGNORECASE if expected.get("$options") == "i" else 0
                if not re.search(expected["$regex"], str(actual or ""), flags):
                    return False
            if not any(operator in expected for operator in ("$in", "$ne", "$nin", "$exists", "$regex", "$options")) and actual != expected:
                return False
        elif isinstance(actual, list):
            if expected not in actual:
                return False
        elif actual != expected:
            return False
    return True


def _project(document, projection):
    result = copy.deepcopy(document)
    if not projection:
        return result
    included = {key for key, enabled in projection.items() if enabled and key != "_id"}
    if included:
        return {key: copy.deepcopy(result[key]) for key in included if key in result}
    for key, enabled in projection.items():
        if not enabled:
            result.pop(key, None)
    return result


class FakeCursor:
    def __init__(self, rows, projection):
        self.rows = [_project(row, projection) for row in rows]

    def sort(self, key, direction=None):
        fields = key if isinstance(key, list) else [(key, direction or 1)]
        for field, order in reversed(fields):
            self.rows.sort(key=lambda row: _value(row, field) or "", reverse=order < 0)
        return self

    def skip(self, count):
        self.rows = self.rows[count:]
        return self

    def limit(self, count):
        self.rows = self.rows[:count]
        return self

    async def to_list(self, length=None):
        return copy.deepcopy(self.rows[:length] if length is not None else self.rows)

    def __aiter__(self):
        self._iterator = iter(copy.deepcopy(self.rows))
        return self

    async def __anext__(self):
        try:
            return next(self._iterator)
        except StopIteration:
            raise StopAsyncIteration


class FakeCollection:
    def __init__(self, rows=()):
        self.rows = copy.deepcopy(list(rows))

    async def find_one(self, query, projection=None, sort=None, session=None):
        matches = [row for row in self.rows if _matches(row, query)]
        if sort and matches:
            fields = sort if isinstance(sort, list) else [sort]
            for field, direction in reversed(fields):
                matches.sort(key=lambda row: _value(row, field) or "", reverse=direction < 0)
        return _project(matches[0], projection) if matches else None

    def find(self, query=None, projection=None, session=None):
        return FakeCursor(
            [row for row in self.rows if _matches(row, query or {})], projection)

    async def insert_one(self, document, session=None):
        self.rows.append(copy.deepcopy(document))

    async def update_one(self, query, update, upsert=False, session=None):
        for row in self.rows:
            if _matches(row, query):
                if "$set" in update:
                    row.update(copy.deepcopy(update["$set"]))
                if "$inc" in update:
                    for key, amount in update["$inc"].items():
                        row[key] = row.get(key, 0) + amount
                return type("UpdateResult", (), {"matched_count": 1})()
        if upsert:
            row = {key: value for key, value in query.items() if not key.startswith("$")}
            row.update(copy.deepcopy(update.get("$set", {})))
            for key, amount in update.get("$inc", {}).items():
                row[key] = row.get(key, 0) + amount
            self.rows.append(row)
            return type("UpdateResult", (), {"matched_count": 1})()
        return type("UpdateResult", (), {"matched_count": 0})()

    async def count_documents(self, query):
        return sum(_matches(row, query) for row in self.rows)

    async def delete_one(self, query):
        for index, row in enumerate(self.rows):
            if _matches(row, query):
                del self.rows[index]
                return type("DeleteResult", (), {"deleted_count": 1})()
        return type("DeleteResult", (), {"deleted_count": 0})()


class FakeDatabase:
    def __init__(self, collections):
        self.collections = {name: FakeCollection(rows) for name, rows in collections.items()}

    def __getattr__(self, name):
        return self.collections.setdefault(name, FakeCollection())

    def __getitem__(self, name):
        return self.__getattr__(name)


class FakeSession:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    def start_transaction(self):
        return self


class FakeClient:
    async def start_session(self):
        return FakeSession()


@pytest.fixture
def fake_db(monkeypatch):
    database = FakeDatabase({
        "programmes": [{"id": "p1", "name": "MSc Computer Science", "short_name": "MSc CS", "code": "MSC-CS-MU-CDOE", "status": "active"}],
        "academic_years": [{"id": "y1", "name": "2025-27", "programme_id": "p1", "status": "active"}],
        "batches": [{"id": "b1", "name": "2025-27", "code": "2025-27", "programme_id": "p1", "academic_year_id": "y1", "status": "active"}],
        "semesters": [{"id": "s1", "name": "Semester 1", "number": 1, "programme_id": "p1", "batch_id": "b1", "status": "active"}],
        "subjects": [{"id": "sub1", "code": "CS101", "name": "Computer Science", "programme_id": "p1", "credits": 4, "status": "active"}],
        "subject_allocations": [{"id": "a1", "programme_id": "p1", "academic_year_id": "y1", "batch_id": "b1", "semester_id": "s1", "subject_id": "sub1", "classification": "compulsory", "credits": 4, "status": "active"}],
        "users": [
            {"id": "admin1", "full_name": "Test Administrator", "role": "super_admin",
             "roles": ["super_admin"], "is_active": True},
            {"id": "faculty1", "full_name": "Active Faculty", "role": "faculty",
             "roles": ["faculty"], "status": "active", "is_active": True,
             "faculty_profile": {"faculty_id": "F001", "assignments": [], "assigned_subjects": []}},
            {"id": "faculty2", "full_name": "Second Faculty", "role": "faculty",
             "roles": ["faculty"], "status": "active", "is_active": True,
             "faculty_profile": {"faculty_id": "F002", "assignments": [], "assigned_subjects": []}},
            {"id": "faculty-inactive", "full_name": "Inactive Faculty", "role": "faculty",
             "roles": ["faculty"], "status": "inactive", "is_active": False,
             "faculty_profile": {"faculty_id": "F003", "assignments": [], "assigned_subjects": []}},
        ],
    })
    monkeypatch.setattr(syllabus_routes, "db", database)
    monkeypatch.setattr(syllabus_service, "db", database)
    monkeypatch.setattr(faculty_assignment_routes, "db", database)
    monkeypatch.setattr(faculty_assignment_service, "db", database)
    monkeypatch.setattr(subject_routes, "db", database)
    monkeypatch.setattr(lecture_routes, "db", database)
    monkeypatch.setattr(lecture_service, "db", database, raising=False)
    monkeypatch.setattr(lecture_routes, "client", FakeClient())
    monkeypatch.setattr(resource_routes, "db", database)
    monkeypatch.setattr(resource_service, "db", database)
    monkeypatch.setattr(question_paper_routes, "db", database)
    monkeypatch.setattr(question_paper_service, "db", database)
    monkeypatch.setattr(portal_routes, "db", database)
    return database


@pytest.fixture
def make_client(fake_db):
    def create(role="super_admin", user=None):
        app = FastAPI()
        app.include_router(syllabus_routes.router, prefix="/api")
        app.include_router(subject_routes.router, prefix="/api")
        app.include_router(faculty_assignment_routes.router, prefix="/api")
        app.include_router(lecture_routes.router, prefix="/api")
        app.include_router(resource_routes.router, prefix="/api")
        app.include_router(question_paper_routes.router, prefix="/api")
        app.include_router(portal_routes.router, prefix="/api")
        role_id = {"faculty": "faculty1", "student": "student1"}.get(role, "admin1")
        app.state.test_user = user or {"id": role_id, "active_role": role}

        async def current_user(request: Request):
            return request.app.state.test_user

        app.dependency_overrides[get_current_user] = current_user

        async def request(method, path, **kwargs):
            async with AsyncClient(
                    transport=ASGITransport(app=app), base_url="http://test") as client:
                return await client.request(method, path, **kwargs)

        def call(method, path, **kwargs):
            return asyncio.run(request(method, path, **kwargs))

        return app, call

    return create


@pytest.fixture
def registration_client(fake_db, monkeypatch):
    import academic_service
    import server
    import subject_service

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(academic_service, "db", fake_db)
    monkeypatch.setattr(subject_service, "db", fake_db)
    app = FastAPI()
    app.include_router(server.api)
    app.state.test_user = {"id": "admin1", "active_role": "super_admin"}

    async def current_user(request: Request):
        return request.app.state.test_user

    app.dependency_overrides[get_current_user] = current_user

    async def request(method, path, **kwargs):
        async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test") as client:
            return await client.request(method, path, **kwargs)

    def call(method, path, **kwargs):
        return asyncio.run(request(method, path, **kwargs))

    return call
