import asyncio


def payload(faculty_id="faculty1", allocation_id="a1"):
    return {
        "faculty_id": faculty_id,
        "allocation_id": allocation_id,
        "start_date": "2025-01-01",
        "end_date": None,
    }


def test_assignment_create_duplicate_prevention_and_history(make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/faculty-assignments", json=payload())
    assert created.status_code == 201
    assignment = created.json()["assignment"]
    assert assignment["allocation_id"] == "a1"
    assert assignment["subject_id"] == "sub1"
    assert assignment["history"][0]["action"] == "created"

    duplicate = call("POST", "/api/admin/faculty-assignments", json=payload())
    assert duplicate.status_code == 409

    history = call("GET", f"/api/admin/faculty-assignments/{assignment['id']}/history")
    assert history.status_code == 200
    assert history.json()["history"][0]["action"] == "created"


def test_assignment_rejects_missing_allocation_and_inactive_faculty(make_client):
    _, call = make_client()
    missing_allocation = call("POST", "/api/admin/faculty-assignments",
                              json=payload(allocation_id="missing"))
    assert missing_allocation.status_code == 422

    inactive_faculty = call("POST", "/api/admin/faculty-assignments",
                            json=payload(faculty_id="faculty-inactive"))
    assert inactive_faculty.status_code == 422


def test_assignment_rejects_invalid_relationships_archived_offerings_and_date_ranges(make_client, fake_db):
    _, call = make_client()
    fake_db.subject_allocations.rows[0]["batch_id"] = "unrelated-batch"
    invalid_relationship = call("POST", "/api/admin/faculty-assignments", json=payload())
    assert invalid_relationship.status_code == 422

    fake_db.subject_allocations.rows[0]["batch_id"] = "b1"
    fake_db.subject_allocations.rows[0]["status"] = "archived"
    archived_allocation = call("POST", "/api/admin/faculty-assignments", json=payload())
    assert archived_allocation.status_code == 422

    fake_db.subject_allocations.rows[0]["status"] = "active"
    invalid_dates = call("POST", "/api/admin/faculty-assignments", json={
        **payload(), "start_date": "2026-03-01", "end_date": "2026-02-28",
    })
    assert invalid_dates.status_code == 422


def test_reassignment_preserves_the_previous_faculty_record(make_client, fake_db):
    _, call = make_client()
    assignment = call("POST", "/api/admin/faculty-assignments", json=payload()).json()["assignment"]

    reassigned = call("PUT", f"/api/admin/faculty-assignments/{assignment['id']}",
                      json=payload(faculty_id="faculty2"))
    assert reassigned.status_code == 200
    current = reassigned.json()["assignment"]
    assert current["faculty_id"] == "faculty2"
    assert current["previous_assignment_id"] == assignment["id"]

    previous_faculty = asyncio.run(fake_db.users.find_one({"id": "faculty1"}))
    previous = previous_faculty["faculty_profile"]["assignments"][0]
    assert previous["id"] == assignment["id"]
    assert previous["status"] == "completed"
    assert previous["history"][-1]["action"] == "reassigned"


def test_status_transition_and_coverage_calculation(make_client):
    _, call = make_client()
    assignment = call("POST", "/api/admin/faculty-assignments", json=payload()).json()["assignment"]

    coverage = call("GET", "/api/admin/faculty-assignments/coverage")
    assert coverage.status_code == 200
    assert coverage.json()["summary"]["assigned_subject_allocations"] == 1
    assert coverage.json()["summary"]["unassigned_subject_allocations"] == 0

    ended = call("PATCH", f"/api/admin/faculty-assignments/{assignment['id']}/status",
                 json={"status": "cancelled"})
    assert ended.status_code == 200
    assert ended.json()["assignment"]["history"][-1]["action"] == "cancelled"
    invalid_transition = call("PATCH", f"/api/admin/faculty-assignments/{assignment['id']}/status",
                              json={"status": "active"})
    assert invalid_transition.status_code == 409

    uncovered = call("GET", "/api/admin/faculty-assignments/coverage")
    assert uncovered.json()["summary"]["unassigned_subject_allocations"] == 1


def test_assignment_writes_require_super_admin(make_client):
    _, call = make_client(role="faculty")
    response = call("POST", "/api/admin/faculty-assignments", json=payload())
    assert response.status_code == 403
