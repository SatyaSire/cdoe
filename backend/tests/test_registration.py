import asyncio

import academic_data as AC


def registration_payload(email="student@example.edu", password="StrongPass1!"):
    return {
        "personal": {
            "full_name": "Test Student",
            "date_of_birth": "2000-01-01",
            "gender": AC.GENDERS[0],
            "email": email,
            "mobile": "9876543210",
            "country_code": "+91",
        },
        "academic": {
            "programme": AC.PROGRAMME["code"],
            "admission_year": "2025-27",
            "batch": "2025-27",
            "semester": 1,
            "elective_code": "",
        },
        "account": {
            "password": password,
            "confirm_password": password,
            "accept_terms": True,
            "accept_privacy": True,
            "accept_declaration": True,
        },
    }


def test_registration_creates_pending_student_with_reference(registration_client):
    response = registration_client("POST", "/api/auth/register",
                                   json=registration_payload())
    assert response.status_code == 200
    assert response.json()["status"] == AC.STATUS["PENDING"]
    assert response.json()["reference_number"]


def test_registration_validation_and_duplicate_email(registration_client):
    invalid = registration_client(
        "POST", "/api/auth/register",
        json=registration_payload(password="weak"),
    )
    assert invalid.status_code == 422
    assert invalid.json()["detail"]["errors"]["password"]

    registration_client("POST", "/api/auth/register", json=registration_payload())
    duplicate = registration_client("POST", "/api/auth/register",
                                    json=registration_payload())
    assert duplicate.status_code == 422
    assert duplicate.json()["detail"]["errors"]["email"]


def test_legacy_faculty_assignment_delete_retains_history(registration_client, fake_db):
    created = registration_client(
        "POST", "/api/admin/faculty/faculty1/assignments",
        json={
            "subject_code": "CS101", "admission_year": "2025-27",
            "batch": "2025-27", "semester": 1, "status": "active",
        },
    )
    assert created.status_code == 201
    assignment_id = created.json()["assignment"]["id"]

    ended = registration_client(
        "DELETE", f"/api/admin/faculty/faculty1/assignments/{assignment_id}")
    assert ended.status_code == 200
    faculty = asyncio.run(fake_db.users.find_one({"id": "faculty1"}))
    assignment = faculty["faculty_profile"]["assignments"][0]
    assert assignment["status"] == "cancelled"
    assert [entry["action"] for entry in assignment["history"]] == ["created", "cancelled"]


def test_admin_dashboard_marks_only_demo_adapter_metrics_as_illustrative(registration_client):
    response = registration_client("GET", "/api/admin/dashboard")

    assert response.status_code == 200
    dashboard = response.json()
    assert "illustrative" not in dashboard
    assert all(isinstance(value, int) for value in dashboard["stats"].values())
