from pathlib import Path

import resource_storage


def faculty_user(allocation_id="a1", permissions=None):
    return {
        "id": "faculty1",
        "full_name": "Active Faculty",
        "active_role": "faculty",
        "status": "active",
        "faculty_profile": {
            "permissions": (
                permissions if permissions is not None else ["upload_study_materials"]
            ),
            "assignments": [{
                "id": "assignment1",
                "allocation_id": allocation_id,
                "status": "active",
            }],
        },
    }


def approved_student():
    return {
        "id": "student1",
        "active_role": "student",
        "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE",
            "batch": "2025-27",
            "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }


def upload_paper(call, title="Semester question paper", allocation_id="a1",
                 content=b"%PDF-1.7\nquestion paper"):
    return call(
        "POST",
        "/api/question-papers/upload",
        data={
            "title": title,
            "description": "Examination paper",
            "allocation_id": allocation_id,
            "exam_type": "end_semester",
            "exam_date": "2026-04-15",
            "duration_minutes": "180",
            "maximum_marks": "100",
            "instructions": "Answer all questions.",
        },
        files={"file": ("paper.pdf", content, "application/pdf")},
    )


def create_payload(title="Question paper", allocation_id="a1"):
    return {
        "title": title,
        "description": "Examination paper",
        "allocation_id": allocation_id,
        "exam_type": "end_semester",
        "exam_date": "2026-04-15",
        "duration_minutes": 180,
        "maximum_marks": 100,
        "instructions": "Answer all questions.",
    }


def create_revision(call, paper_id, title="Revised question paper",
                    content=b"%PDF-1.7\nrevised paper"):
    return call(
        "POST",
        f"/api/question-papers/{paper_id}/versions",
        data={
            "title": title,
            "description": "Revised examination paper",
            "allocation_id": "a1",
            "exam_type": "end_semester",
            "exam_date": "2026-04-15",
            "duration_minutes": "180",
            "maximum_marks": "100",
            "instructions": "Answer all questions.",
        },
        files={"file": ("paper-v2.pdf", content, "application/pdf")},
    )


def test_question_paper_lifecycle_versions_and_role_visibility(
        make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    faculty_app, faculty_call = make_client(
        role="faculty", user=faculty_user())
    meta = faculty_call("GET", "/api/question-papers/meta").json()
    assert meta["can_create"] is True
    assert meta["can_review"] is False
    assert meta["allocations"][0]["subject_code"] == "CS101"
    assert "end_semester" in meta["exam_types"]
    assert meta["max_upload_bytes"] == resource_storage.MAX_UPLOAD_BYTES

    created = upload_paper(faculty_call)
    assert created.status_code == 201
    paper = created.json()["question_paper"]
    assert paper["status"] == "draft"
    assert paper["version"] == 1
    assert paper["academic_context"]["subject_code"] == "CS101"
    assert paper["document"]["file_name"] == "paper.pdf"
    assert "storage_key" not in paper
    assert faculty_call("GET", "/api/question-papers?tab=mine").json()["pagination"]["total"] == 1

    submitted = faculty_call("POST", f"/api/question-papers/{paper['id']}/submit")
    assert submitted.status_code == 200
    assert submitted.json()["question_paper"]["status"] == "submitted"
    _, admin_call = make_client()
    review_queue = admin_call("GET", "/api/question-papers?tab=review")
    assert review_queue.json()["pagination"]["total"] == 1

    student_call_app, student_call = make_client(
        role="student", user=approved_student())
    assert student_call("GET", "/api/question-papers").json()["pagination"]["total"] == 0
    assert student_call("GET", "/api/question-papers?tab=all").status_code == 422
    assert admin_call(
        "POST", f"/api/question-papers/{paper['id']}/review",
        json={"action": "approve", "comment": ""},
    ).json()["question_paper"]["status"] == "approved"
    assert admin_call(
        "POST", f"/api/question-papers/{paper['id']}/publish"
    ).json()["question_paper"]["status"] == "published"
    student_detail = student_call(
        "GET", f"/api/question-papers/{paper['id']}"
    ).json()["question_paper"]
    assert student_detail["status"] == "published"
    assert "created_by" not in student_detail
    assert student_detail["review_history"] == []
    assert student_detail["lifecycle_history"] == []
    student_versions = student_call(
        "GET", f"/api/question-papers/{paper['id']}/versions"
    ).json()
    assert student_versions["reviews"] == []
    assert "created_by_name" not in student_versions["versions"][0]
    assert "lifecycle_history" not in student_versions["versions"][0]
    admin_detail = admin_call(
        "GET", f"/api/question-papers/{paper['id']}"
    ).json()["question_paper"]
    assert any(event["action"] == "published" for event in admin_detail["lifecycle_history"])
    assert student_call(
        "GET", f"/api/question-papers/{paper['id']}/download"
    ).content == b"%PDF-1.7\nquestion paper"

    archived = admin_call("POST", f"/api/question-papers/{paper['id']}/archive")
    assert archived.json()["question_paper"]["status"] == "archived"
    assert student_call("GET", f"/api/question-papers/{paper['id']}").status_code == 404
    restored = admin_call("POST", f"/api/question-papers/{paper['id']}/restore")
    assert restored.json()["question_paper"]["status"] == "published"

    other_faculty = faculty_user()
    other_faculty["id"] = "faculty2"
    _, other_faculty_call = make_client(role="faculty", user=other_faculty)
    unauthorized_revision = create_revision(other_faculty_call, paper["id"])
    assert unauthorized_revision.status_code == 403

    revision = create_revision(faculty_call, paper["id"])
    assert revision.status_code == 201
    revised = revision.json()["question_paper"]
    assert revised["version"] == 2
    assert revised["status"] == "draft"
    assert student_call("GET", f"/api/question-papers/{paper['id']}").status_code == 200
    assert faculty_call("POST", f"/api/question-papers/{revised['id']}/submit").status_code == 200
    assert admin_call(
        "POST", f"/api/question-papers/{revised['id']}/review",
        json={"action": "approve", "comment": "Approved revision"},
    ).status_code == 200
    assert admin_call(
        "POST", f"/api/question-papers/{revised['id']}/publish"
    ).status_code == 200
    history = admin_call(
        "GET", f"/api/question-papers/{revised['id']}/versions"
    ).json()
    assert [row["version"] for row in history["versions"]] == [2, 1]
    assert history["reviews"][0]["comment"] == "Approved revision"
    assert any(event["action"] == "revision_created" for event in history["versions"][1]["lifecycle_history"])
    assert any(event["action"] == "superseded_by_publication" for event in history["versions"][1]["lifecycle_history"])
    assert fake_db.question_papers.rows[0]["status"] == "archived"
    student_list = student_call("GET", "/api/question-papers?tab=published")
    assert [row["id"] for row in student_list.json()["question_papers"]] == [revised["id"]]
    assert faculty_app.state.test_user["id"] == "faculty1"
    assert student_call_app.state.test_user["status"] == "approved"


def test_question_paper_permissions_academic_validation_and_student_cohort(
        make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    _, no_permission_call = make_client(
        role="faculty", user=faculty_user(permissions=[]))
    assert no_permission_call("GET", "/api/question-papers/meta").json()["can_create"] is False
    assert no_permission_call(
        "POST", "/api/question-papers", json=create_payload()
    ).status_code == 403

    _, call = make_client()
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    own_paper = upload_paper(call, title="Administrator submission").json()["question_paper"]
    assert call("POST", f"/api/question-papers/{own_paper['id']}/submit").status_code == 200
    self_review = call(
        "POST", f"/api/question-papers/{own_paper['id']}/review",
        json={"action": "approve", "comment": ""},
    )
    assert self_review.status_code == 403
    assert self_review.json()["detail"]["code"] == "SELF_REVIEW_NOT_ALLOWED"

    invalid = call("POST", "/api/question-papers", json=create_payload(allocation_id="missing"))
    assert invalid.status_code == 422
    fake_db.batches.rows[0]["academic_year_id"] = "mismatched-year"
    mismatched = call("POST", "/api/question-papers", json=create_payload())
    assert mismatched.status_code == 422
    fake_db.batches.rows[0]["academic_year_id"] = "y1"

    fake_db.subjects.rows.append({
        "id": "sub2", "code": "CS202", "name": "Second Subject",
        "programme_id": "p1", "status": "active",
    })
    fake_db.subject_allocations.rows.append({
        "id": "a2", "programme_id": "p1", "academic_year_id": "y1",
        "batch_id": "b1", "semester_id": "s1", "subject_id": "sub2",
        "classification": "compulsory", "credits": 4, "status": "active",
    })
    other_cohort_paper = upload_paper(
        call, title="Not enrolled", allocation_id="a2",
        content=b"%PDF-1.7\nnot enrolled",
    ).json()["question_paper"]
    assert call(
        "POST", f"/api/question-papers/{other_cohort_paper['id']}/submit"
    ).status_code == 200
    assert call(
        "POST", f"/api/question-papers/{other_cohort_paper['id']}/review",
        json={"action": "approve", "comment": ""},
    ).status_code == 200
    assert call(
        "POST", f"/api/question-papers/{other_cohort_paper['id']}/publish"
    ).status_code == 200
    _, student_call = make_client(role="student", user=approved_student())
    papers = student_call("GET", "/api/question-papers").json()["question_papers"]
    assert all(row["allocation_id"] != "a2" for row in papers)
    assert student_call(
        "GET", f"/api/question-papers/{other_cohort_paper['id']}"
    ).status_code == 404


def test_faculty_submit_requires_existing_resource_permission(
        make_client, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    app, call = make_client(role="faculty", user=faculty_user())
    paper = upload_paper(call).json()["question_paper"]
    app.state.test_user["faculty_profile"]["permissions"] = []
    assert call(
        "POST", f"/api/question-papers/{paper['id']}/submit"
    ).status_code == 403


def test_question_paper_server_search_filter_pagination_and_summary(make_client, fake_db):
    _, call = make_client()
    for title in ("Alpha exam", "Beta exam", "Gamma exam"):
        assert call("POST", "/api/question-papers", json=create_payload(title)).status_code == 201

    page = call("GET", "/api/question-papers", params={
        "tab": "all", "search": "exam", "page": 2, "page_size": 1,
        "sort": "title", "sort_order": "asc",
    })
    assert page.status_code == 200
    assert len(page.json()["question_papers"]) == 1
    assert page.json()["pagination"] == {
        "page": 2, "page_size": 1, "total": 3, "pages": 3,
    }
    filtered = call("GET", "/api/question-papers", params={
        "tab": "all", "search": "beta",
    })
    assert [row["title"] for row in filtered.json()["question_papers"]] == ["Beta exam"]
    summary = call("GET", "/api/question-papers/summary").json()["summary"]
    assert summary["total"] == 3
    assert summary["by_status"]["draft"] == 3


def test_question_paper_upload_metadata_failure_cleans_private_file(
        make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))

    async def fail_insert(_record):
        raise RuntimeError("simulated metadata failure")

    monkeypatch.setattr(fake_db.question_papers, "insert_one", fail_insert)
    _, call = make_client()
    response = upload_paper(call)
    assert response.status_code == 503
    assert list(Path(tmp_path).iterdir()) == []


def test_json_created_draft_can_receive_private_document_before_submit(
        make_client, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    _, call = make_client(role="faculty", user=faculty_user())
    created = call(
        "POST", "/api/question-papers", json=create_payload("Metadata first")
    )
    assert created.status_code == 201
    paper = created.json()["question_paper"]
    assert paper["document"] is None

    attached = call(
        "POST", f"/api/question-papers/{paper['id']}/upload",
        files={"file": ("paper.pdf", b"%PDF-1.7\nattached", "application/pdf")},
    )
    assert attached.status_code == 200
    assert attached.json()["question_paper"]["document"]["file_name"] == "paper.pdf"
    assert call("POST", f"/api/question-papers/{paper['id']}/submit").status_code == 200


def test_failed_revision_persistence_cleans_new_file_and_keeps_source_current(
        make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    _, call = make_client()
    source = upload_paper(call).json()["question_paper"]
    assert call("POST", f"/api/question-papers/{source['id']}/submit").status_code == 200
    assert call(
        "POST", f"/api/question-papers/{source['id']}/review",
        json={"action": "approve", "comment": ""},
    ).status_code == 200
    assert call("POST", f"/api/question-papers/{source['id']}/publish").status_code == 200

    async def fail_insert(_record):
        raise RuntimeError("simulated revision metadata failure")

    monkeypatch.setattr(fake_db.question_papers, "insert_one", fail_insert)
    response = create_revision(call, source["id"])
    assert response.status_code == 503
    assert len(list(Path(tmp_path).glob("*.pdf"))) == 1
    assert fake_db.question_papers.rows[0]["is_current"] is True
