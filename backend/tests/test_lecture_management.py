from datetime import date, timedelta


def schedule_payload(**overrides):
    value = {
        "allocation_id": "a1",
        "assignment_id": "assignment1",
        "scheduled_date": (date.today() + timedelta(days=1)).isoformat(),
        "start_time": "09:00",
        "end_time": "10:00",
        "delivery_mode": "in_person",
        "venue": "Room 1",
        "title": "Lecture 1",
        "description": "",
    }
    return {**value, **overrides}


def enable_assignment(fake_db, faculty_id="faculty1", assignment_id="assignment1",
                      allocation_id="a1"):
    faculty = next(row for row in fake_db.users.rows if row["id"] == faculty_id)
    assignment = {
        "id": assignment_id,
        "allocation_id": allocation_id,
        "status": "active",
        "start_date": date.today().isoformat(),
        "end_date": None,
    }
    faculty["faculty_profile"]["assignments"] = [assignment]
    faculty["faculty_profile"]["assigned_subjects"] = [assignment]


def create_lecture(call, payload=None):
    return call("POST", "/api/lectures", json=payload or schedule_payload())


def test_schedule_creation_and_duration_snapshot(make_client, fake_db):
    enable_assignment(fake_db)
    _, call = make_client()
    response = create_lecture(call)
    assert response.status_code == 201
    lecture = response.json()["lecture"]
    assert lecture["status"] == "scheduled"
    assert lecture["duration_minutes"] == 60
    assert lecture["faculty_id"] == "faculty1"
    assert lecture["allocation_id"] == "a1"
    assert lecture["history"][0]["action"] == "scheduled"


def test_schedule_rejects_missing_inactive_and_unrelated_assignments(make_client, fake_db):
    _, call = make_client()
    enable_assignment(fake_db, allocation_id="other-allocation")
    missing = create_lecture(call)
    assert missing.status_code == 422

    enable_assignment(fake_db, faculty_id="faculty-inactive")
    inactive = create_lecture(call, schedule_payload(
        assignment_id="assignment1"))
    assert inactive.status_code == 422

    enable_assignment(fake_db, allocation_id="a1")
    fake_db.subject_allocations.rows[0]["status"] = "archived"
    archived = create_lecture(call)
    assert archived.status_code == 422


def test_schedule_rejects_invalid_date_range_and_delivery_location(make_client, fake_db):
    enable_assignment(fake_db)
    _, call = make_client()
    invalid_time = create_lecture(call, schedule_payload(start_time="10:00", end_time="10:00"))
    assert invalid_time.status_code == 422

    past = create_lecture(call, schedule_payload(scheduled_date=(date.today() - timedelta(days=1)).isoformat()))
    assert past.status_code == 422

    no_venue = create_lecture(call, schedule_payload(venue=""))
    assert no_venue.status_code == 422

    no_https = create_lecture(call, schedule_payload(
        delivery_mode="online", meeting_url="http://example.test", venue=""))
    assert no_https.status_code == 422


def test_conflict_detection_uses_overlapping_intervals_and_shared_batch(make_client, fake_db):
    enable_assignment(fake_db)
    enable_assignment(fake_db, faculty_id="faculty2", assignment_id="assignment2")
    _, call = make_client()
    first = create_lecture(call, schedule_payload(start_time="09:00", end_time="10:00"))
    assert first.status_code == 201

    adjacent = create_lecture(call, schedule_payload(start_time="10:00", end_time="11:00"))
    assert adjacent.status_code == 201

    enable_assignment(fake_db, faculty_id="faculty2", assignment_id="assignment2")
    same_batch = create_lecture(call, schedule_payload(
        assignment_id="assignment2", start_time="09:30", end_time="10:30"))
    assert same_batch.status_code == 409
    assert "batch" in [row["kind"] for row in same_batch.json()["detail"]["errors"]["conflicts"]]

    fake_db.batches.rows.append({
        **fake_db.batches.rows[0], "id": "batch2", "code": "2026-28", "name": "2026-28",
    })
    fake_db.academic_years.rows.append({
        **fake_db.academic_years.rows[0], "id": "year2", "name": "2026-28",
    })
    fake_db.semesters.rows.append({
        **fake_db.semesters.rows[0], "id": "semester2", "batch_id": "batch2",
    })
    fake_db.subject_allocations.rows.append({
        **fake_db.subject_allocations.rows[0], "id": "allocation2",
        "academic_year_id": "year2", "batch_id": "batch2", "semester_id": "semester2",
    })
    enable_assignment(fake_db, faculty_id="faculty2", assignment_id="assignment2",
                      allocation_id="allocation2")
    different_batch = create_lecture(call, schedule_payload(
        allocation_id="allocation2", assignment_id="assignment2", start_time="09:30",
        end_time="10:30"))
    assert different_batch.status_code == 201

    enable_assignment(fake_db, faculty_id="faculty1", assignment_id="assignment3",
                      allocation_id="allocation2")
    faculty_overlap = create_lecture(call, schedule_payload(
        allocation_id="allocation2", assignment_id="assignment3",
        start_time="09:30", end_time="10:30"))
    assert faculty_overlap.status_code == 409
    assert "faculty" in [row["kind"] for row in faculty_overlap.json()["detail"]["errors"]["conflicts"]]


def test_reschedule_history_cancellation_restore_and_conflict(make_client, fake_db):
    enable_assignment(fake_db)
    _, call = make_client()
    created = create_lecture(call)
    lecture = created.json()["lecture"]
    changed = call("PUT", f"/api/lectures/{lecture['id']}", json=schedule_payload(
        scheduled_date=(date.today() + timedelta(days=2)).isoformat(),
        start_time="11:00", end_time="12:30"))
    assert changed.status_code == 200
    assert changed.json()["lecture"]["duration_minutes"] == 90
    assert changed.json()["lecture"]["history"][-1]["action"] == "rescheduled"

    cancelled = call("PATCH", f"/api/lectures/{lecture['id']}/cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["lecture"]["status"] == "cancelled"
    restored = call("PATCH", f"/api/lectures/{lecture['id']}/restore")
    assert restored.status_code == 200
    assert restored.json()["lecture"]["status"] == "scheduled"
    assert call("PATCH", f"/api/lectures/{lecture['id']}/cancel").status_code == 200
    assert call("PATCH", f"/api/lectures/{lecture['id']}/cancel").status_code == 409


def test_completion_is_separate_and_retains_published_syllabus_references(make_client, fake_db):
    enable_assignment(fake_db)
    fake_db.syllabuses.rows.append({
        "id": "syllabus1", "allocation_id": "a1", "version": 1,
        "title": "Published CS", "status": "published",
        "units": [{
            "id": "unit1", "title": "Unit 1", "status": "active",
            "chapters": [{
                "id": "chapter1", "title": "Chapter 1", "status": "active",
                "topics": [{
                    "id": "topic1", "title": "Topic 1", "status": "active",
                    "subtopics": [],
                }],
            }],
        }],
    })
    _, call = make_client()
    lecture = create_lecture(call).json()["lecture"]
    completed = call("POST", f"/api/lectures/{lecture['id']}/complete", json={
        "actual_date": date.today().isoformat(),
        "actual_start_time": "09:10", "actual_end_time": "10:35",
        "delivered_by_faculty_id": "faculty1",
        "delivery_mode": "in_person", "venue": "Room 2",
        "syllabus_id": "syllabus1", "topic_ids": ["topic1"], "notes": "Covered topic.",
    })
    assert completed.status_code == 200
    assert completed.json()["lecture"]["status"] == "completed"
    assert completed.json()["delivery"]["duration_minutes"] == 85
    assert completed.json()["delivery"]["syllabus_refs"][0]["topics"][0]["path"] == "Unit 1 › Chapter 1 › Topic 1"
    again = call("POST", f"/api/lectures/{lecture['id']}/complete", json={
        "actual_date": date.today().isoformat(),
        "actual_start_time": "09:00", "actual_end_time": "10:00",
    })
    assert again.status_code == 409
    assert call("PUT", f"/api/lectures/{lecture['id']}", json=schedule_payload()).status_code == 409


def test_completion_rejects_unpublished_or_foreign_syllabus_topics(make_client, fake_db):
    enable_assignment(fake_db)
    _, call = make_client()
    lecture = create_lecture(call).json()["lecture"]
    response = call("POST", f"/api/lectures/{lecture['id']}/complete", json={
        "actual_date": date.today().isoformat(),
        "actual_start_time": "09:00", "actual_end_time": "10:00",
        "syllabus_id": "missing", "topic_ids": ["missing-topic"],
    })
    assert response.status_code == 422


def test_lecture_authorization_scopes_faculty_and_approved_students(make_client, fake_db):
    enable_assignment(fake_db)
    admin_app, admin_call = make_client()
    lecture = create_lecture(admin_call).json()["lecture"]

    faculty_app, faculty_call = make_client("faculty")
    own = faculty_call("GET", "/api/lectures")
    assert own.status_code == 200
    assert [row["id"] for row in own.json()["lectures"]] == [lecture["id"]]
    assert faculty_call("POST", "/api/lectures", json=schedule_payload()).status_code == 403
    delivered = faculty_call("POST", f"/api/lectures/{lecture['id']}/complete", json={
        "actual_date": date.today().isoformat(),
        "actual_start_time": "09:00", "actual_end_time": "10:00",
    })
    assert delivered.status_code == 200

    student_app, student_call = make_client("student")
    student_app.state.test_user.update({
        "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE",
            "batch": "2025-27", "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    })
    student_schedule = student_call("GET", "/api/lectures")
    assert student_schedule.status_code == 200
    assert [row["id"] for row in student_schedule.json()["lectures"]] == [lecture["id"]]
    assert student_call("POST", "/api/lectures", json=schedule_payload()).status_code == 403
    assert admin_app.state.test_user["active_role"] == "super_admin"


def test_lecture_reporting_uses_recorded_delivery_hours(make_client, fake_db):
    enable_assignment(fake_db)
    _, call = make_client()
    lecture = create_lecture(call).json()["lecture"]
    call("POST", f"/api/lectures/{lecture['id']}/complete", json={
        "actual_date": date.today().isoformat(),
        "actual_start_time": "09:00", "actual_end_time": "10:30",
    })
    result = call("GET", "/api/lectures/coverage")
    assert result.status_code == 200
    assert result.json()["summary"]["completed_lectures"] == 1
    assert result.json()["summary"]["actual_teaching_hours"] == 1.5
    filtered = call("GET", "/api/lectures/coverage", params={"search": "not a lecture"})
    assert filtered.status_code == 200
    assert filtered.json()["summary"]["completed_lectures"] == 0
