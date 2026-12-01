def test_student_subjects_use_enrollment_snapshot_and_scoped_allocation(make_client):
    user = {
        "id": "student1", "active_role": "student", "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE", "admission_year": "2025-27",
            "batch": "2025-27", "semester": 1,
            "enrollment": {
                "enrolled_subjects": [{
                    "id": "sub1", "code": "CS101", "name": "Snapshot subject",
                    "credits": 3, "classification": "elective",
                }],
            },
        },
    }
    _, call = make_client(role="student", user=user)

    response = call("GET", "/api/portal/subjects")

    assert response.status_code == 200
    subjects = response.json()["subjects"]
    assert len(subjects) == 1
    assert subjects[0]["allocation_id"] == "a1"
    assert subjects[0]["subject"]["name"] == "Snapshot subject"
    assert subjects[0]["classification"] == "elective"
    assert subjects[0]["credits"] == 3


def test_student_portal_requires_approved_registration(make_client):
    user = {
        "id": "student1", "active_role": "student", "status": "pending",
        "academic": {"enrollment": {"enrolled_subjects": []}},
    }
    _, call = make_client(role="student", user=user)

    response = call("GET", "/api/portal/subjects")

    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "NOT_APPROVED"


def test_syllabus_list_exposes_only_published_allocated_records(make_client, fake_db):
    user = {
        "id": "student1", "active_role": "student", "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE", "batch": "2025-27", "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }
    fake_db.syllabuses.rows.extend([
        {
            "id": "published1", "allocation_id": "a1", "title": "Published",
            "version": 1, "status": "published",
            "units": [{
                "id": "unit1", "title": "Unit 1", "status": "active",
                "created_by": "admin1",
                "chapters": [
                    {"id": "chapter1", "title": "Chapter 1", "status": "active"},
                    {"id": "archived1", "title": "Hidden", "status": "archived"},
                ],
            }],
            "created_by": "admin1", "history": [{"user_id": "admin1"}],
        },
        {"id": "draft1", "allocation_id": "a1", "title": "Draft", "status": "draft"},
        {"id": "other1", "allocation_id": "a2", "title": "Other", "status": "published"},
    ])
    _, call = make_client(role="student", user=user)

    response = call("GET", "/api/portal/syllabuses?allocation_id=a1")

    assert response.status_code == 200
    syllabuses = response.json()["syllabuses"]
    assert [row["id"] for row in syllabuses] == ["published1"]
    assert syllabuses[0]["units"][0]["chapters"] == [
        {"id": "chapter1", "title": "Chapter 1"}
    ]
    assert "created_by" not in syllabuses[0]
    assert "history" not in syllabuses[0]


def test_student_cannot_query_syllabus_for_unenrolled_allocation(make_client):
    user = {
        "id": "student1", "active_role": "student", "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE", "batch": "2025-27", "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }
    _, call = make_client(role="student", user=user)

    response = call("GET", "/api/portal/syllabuses?allocation_id=a2")

    assert response.status_code == 404


def test_faculty_syllabus_visibility_uses_active_assignment_scope(make_client, fake_db):
    user = {
        "id": "faculty1", "active_role": "faculty",
        "faculty_profile": {"assignments": [
            {"id": "assignment1", "allocation_id": "a1", "status": "active"},
            {"id": "assignment2", "allocation_id": "a2", "status": "inactive"},
        ]},
    }
    fake_db.syllabuses.rows.extend([
        {"id": "assigned", "allocation_id": "a1", "title": "Assigned", "status": "published", "units": []},
        {"id": "unassigned", "allocation_id": "a2", "title": "Unassigned", "status": "published", "units": []},
    ])
    _, call = make_client(role="faculty", user=user)

    response = call("GET", "/api/portal/syllabuses")

    assert response.status_code == 200
    assert [row["id"] for row in response.json()["syllabuses"]] == ["assigned"]


def test_faculty_subjects_include_only_active_assignments(make_client):
    user = {
        "id": "faculty1", "active_role": "faculty",
        "faculty_profile": {
            "assignments": [
                {"id": "assignment1", "allocation_id": "a1", "status": "active"},
                {"id": "assignment2", "allocation_id": "a2", "status": "inactive"},
            ],
        },
    }
    _, call = make_client(role="faculty", user=user)

    response = call("GET", "/api/portal/subjects")

    assert response.status_code == 200
    subjects = response.json()["subjects"]
    assert [row["allocation_id"] for row in subjects] == ["a1"]
    assert subjects[0]["assignment"]["id"] == "assignment1"


def test_other_roles_cannot_use_academic_portal(make_client):
    _, call = make_client(role="super_admin")

    response = call("GET", "/api/portal/subjects")

    assert response.status_code == 403


def test_faculty_profile_exposes_only_allowlisted_self_fields(make_client):
    user = {
        "id": "faculty1", "active_role": "faculty", "full_name": "Active Faculty",
        "email": "faculty@example.test", "mobile": "1234567890", "country_code": "+91",
        "status": "active", "is_active": True, "faculty_profile": {
            "faculty_id": "F001", "designation": "Lecturer", "department": "Computer Science",
            "permissions": ["admin_only_permission"],
        },
        "password_hash": "never return",
    }
    _, call = make_client(role="faculty", user=user)

    response = call("GET", "/api/portal/profile")

    assert response.status_code == 200
    profile = response.json()["profile"]
    assert profile["faculty_id"] == "F001"
    assert profile["department"] == "Computer Science"
    assert "permissions" not in profile
    assert "password_hash" not in profile


def test_faculty_can_update_only_contact_fields(make_client, fake_db):
    user = {
        "id": "faculty1", "active_role": "faculty", "full_name": "Active Faculty",
        "email": "faculty@example.test", "mobile": "1234567890", "country_code": "+91",
        "status": "active",
    }
    _, call = make_client(role="faculty", user=user)
    stored = next(row for row in fake_db.users.rows if row["id"] == "faculty1")
    stored["email"] = "faculty1@example.test"
    stored["academic"] = {"programme": "locked"}

    response = call("PATCH", "/api/portal/profile/contact", json={
        "mobile": "9876543210", "country_code": "+91",
    })

    assert response.status_code == 200
    assert response.json()["editable"]["mobile"] == "9876543210"
    assert stored["mobile"] == "9876543210"
    assert stored["email"] == "faculty1@example.test"
    assert stored["academic"] == {"programme": "locked"}


def test_profile_update_rejects_academic_and_admin_fields(make_client):
    user = {"id": "faculty1", "active_role": "faculty", "status": "active"}
    _, call = make_client(role="faculty", user=user)

    response = call("PATCH", "/api/portal/profile/contact", json={
        "mobile": "9876543210", "status": "super_admin",
    })

    assert response.status_code == 422


def test_student_dashboard_uses_authenticated_snapshot_without_sample_announcements(
        registration_client):
    app, call = registration_client()
    app.state.test_user = {
        "id": "student1", "active_role": "student", "status": "approved",
        "full_name": "Actual Student",
        "academic": {
            "programme": "MSC-CS-MU-CDOE", "batch": "2025-27", "semester": 1,
            "enrollment": {
                "subject_count": 1, "total_credits": 4,
                "enrolled_subjects": [{"code": "CS101", "name": "Snapshot subject", "credits": 4}],
            },
        },
    }

    response = call("GET", "/api/student/dashboard")

    assert response.status_code == 200
    result = response.json()
    assert result["programme"] == "MSc Computer Science"
    assert result["enrolled_subjects"][0]["name"] == "Snapshot subject"
    assert result["announcements"] == []
    assert result["syllabus_progress"] is None


def test_faculty_dashboard_uses_only_authenticated_active_assignments(registration_client):
    app, call = registration_client()
    app.state.test_user = {
        "id": "faculty1", "active_role": "faculty", "status": "active",
        "full_name": "Assigned Faculty",
        "faculty_profile": {
            "faculty_id": "F001", "designation": "Lecturer",
            "department": "Computer Science",
            "assignments": [
                {"id": "assignment1", "allocation_id": "a1", "status": "active"},
                {"id": "assignment2", "allocation_id": "a2", "status": "inactive"},
            ],
        },
    }

    response = call("GET", "/api/faculty/dashboard")

    assert response.status_code == 200
    result = response.json()
    assert result["faculty_id"] == "F001"
    assert [row["allocation_id"] for row in result["assigned_subjects"]] == ["a1"]
    assert result["pending_appointments"] is None
    assert result["syllabus_coverage"] is None


def test_student_and_faculty_dashboards_reject_other_roles(registration_client):
    app, call = registration_client()
    app.state.test_user = {"id": "student1", "active_role": "student", "status": "approved"}
    assert call("GET", "/api/faculty/dashboard").status_code == 403

    app.state.test_user = {"id": "faculty1", "active_role": "faculty", "status": "active"}
    assert call("GET", "/api/student/dashboard").status_code == 403
