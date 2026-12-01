from pathlib import Path

import resource_storage


def student_user():
    return {
        "id": "student1", "active_role": "student", "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE", "batch": "2025-27", "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }


def create_link(call, **overrides):
    payload = {
        "title": "Course reference", "description": "Approved reading",
        "resource_type": "external_link", "link_url": "https://example.edu/resource",
        "allocation_id": "a1", "audience": ["student"],
    }
    payload.update(overrides)
    return call("POST", "/api/learning-resources", json=payload)


def upload_pdf(call, title="Lecture notes"):
    return call(
        "POST", "/api/learning-resources/upload",
        data={
            "title": title, "description": "Course notes",
            "resource_type": "study_material", "category_id": "",
            "allocation_id": "a1", "audience": "student,faculty",
        },
        files={"file": ("notes.pdf", b"%PDF-1.7\nresource content", "application/pdf")},
    )


def test_resource_reference_validation_categories_and_draft_edit(make_client, fake_db):
    _, call = make_client()
    assert create_link(call, title=" a").status_code == 422
    invalid = create_link(call, allocation_id="missing")
    assert invalid.status_code == 422

    invalid_category = call("POST", "/api/learning-resources/categories", json={
        "name": "  ", "description": "Whitespace-only name",
    })
    assert invalid_category.status_code == 422
    category = call("POST", "/api/learning-resources/categories", json={
        "name": "Reference books", "description": "Permitted course reading",
    })
    assert category.status_code == 201
    category_id = category.json()["category"]["id"]
    invalid_category_update = call(
        "PATCH", f"/api/learning-resources/categories/{category_id}", json={"name": "  "})
    assert invalid_category_update.status_code == 422
    created = create_link(call, category_id=category_id)
    assert created.status_code == 201
    resource = created.json()["resource"]
    assert resource["status"] == "draft"
    assert resource["academic_context"]["subject_code"] == "CS101"

    updated = call("PUT", f"/api/learning-resources/{resource['id']}", json={
        "title": "Updated course reference", "description": "Revised description",
        "resource_type": "external_link", "link_url": "https://example.edu/updated",
        "allocation_id": "a1", "category_id": category_id,
        "audience": ["student"],
    })
    assert updated.status_code == 200
    assert updated.json()["resource"]["title"] == "Updated course reference"
    assert updated.json()["resource"]["link_url"] == "https://example.edu/updated"
    duplicate = create_link(
        call, category_id=category_id, link_url="https://example.edu/updated")
    assert duplicate.status_code == 409


def test_publish_archive_restore_and_student_visibility(make_client, fake_db):
    _, admin_call = make_client()
    response = create_link(admin_call)
    assert response.status_code == 201
    resource = response.json()["resource"]
    assert admin_call("POST", f"/api/learning-resources/{resource['id']}/publish").status_code == 200

    _, student_call = make_client(role="student", user=student_user())
    listing = student_call("GET", "/api/learning-resources")
    assert listing.status_code == 200
    assert [row["id"] for row in listing.json()["resources"]] == [resource["id"]]

    archived = admin_call("POST", f"/api/learning-resources/{resource['id']}/archive")
    assert archived.status_code == 200
    assert student_call("GET", f"/api/learning-resources/{resource['id']}").status_code == 404
    assert admin_call("POST", f"/api/learning-resources/{resource['id']}/restore").status_code == 200
    assert student_call("GET", f"/api/learning-resources/{resource['id']}").status_code == 200


def test_unpublished_and_wrong_audience_resources_are_not_visible_to_students(make_client, fake_db):
    _, admin_call = make_client()
    draft = create_link(admin_call, audience=["student"])
    assert draft.status_code == 201
    _, student_call = make_client(role="student", user=student_user())
    assert student_call("GET", f"/api/learning-resources/{draft.json()['resource']['id']}").status_code == 404

    faculty_only = create_link(admin_call, title="Faculty-only reference", audience=["faculty"])
    assert faculty_only.status_code == 201
    admin_call("POST", f"/api/learning-resources/{faculty_only.json()['resource']['id']}/publish")
    listed = student_call("GET", "/api/learning-resources")
    assert all(row["title"] != "Faculty-only reference" for row in listed.json()["resources"])


def test_faculty_upload_permission_and_assignment_scope(make_client, fake_db):
    app, call = make_client(role="faculty")
    denied = call("POST", "/api/learning-resources", json={
        "title": "Faculty notes", "resource_type": "external_link",
        "link_url": "https://example.edu/notes", "allocation_id": "a1",
        "audience": ["student"],
    })
    assert denied.status_code == 403

    faculty = next(row for row in fake_db.users.rows if row["id"] == "faculty1")
    assignment = {"id": "assignment1", "allocation_id": "a1", "status": "active"}
    faculty["faculty_profile"]["permissions"] = ["upload_study_materials"]
    faculty["faculty_profile"]["assignments"] = [assignment]
    app.state.test_user["faculty_profile"] = faculty["faculty_profile"]
    allowed = call("POST", "/api/learning-resources", json={
        "title": "Faculty notes", "resource_type": "external_link",
        "link_url": "https://example.edu/notes", "allocation_id": "a1",
        "audience": ["student"],
    })
    assert allowed.status_code == 201
    unassigned = call("POST", "/api/learning-resources", json={
        "title": "Other notes", "resource_type": "external_link",
        "link_url": "https://example.edu/other", "allocation_id": "other",
        "audience": ["student"],
    })
    assert unassigned.status_code == 422


def test_upload_download_validation_and_file_metadata(make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    _, call = make_client()
    response = upload_pdf(call)
    assert response.status_code == 201
    resource = response.json()["resource"]
    assert resource["file_name"] == "notes.pdf"
    assert resource["file_size"] == len(b"%PDF-1.7\nresource content")
    assert "storage_key" not in resource
    duplicate = upload_pdf(call)
    assert duplicate.status_code == 409
    assert len(list(Path(tmp_path).glob("*.pdf"))) == 1

    invalid = call(
        "POST", "/api/learning-resources/upload",
        data={"title": "Unsafe", "resource_type": "study_material", "audience": "student"},
        files={"file": ("run.exe", b"MZ executable", "application/octet-stream")},
    )
    assert invalid.status_code == 422

    assert call("POST", f"/api/learning-resources/{resource['id']}/publish").status_code == 200
    download = call("GET", f"/api/learning-resources/{resource['id']}/download")
    assert download.status_code == 200
    assert download.content == b"%PDF-1.7\nresource content"


def test_failed_metadata_persistence_cleans_uploaded_file(make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))

    async def fail_insert(_record):
        raise RuntimeError("simulated metadata failure")

    monkeypatch.setattr(fake_db.learning_resources, "insert_one", fail_insert)
    _, call = make_client()
    response = upload_pdf(call)
    assert response.status_code == 503
    assert list(Path(tmp_path).iterdir()) == []


def test_published_replacement_keeps_prior_version_and_pagination_filters(make_client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(resource_storage, "STORAGE_ROOT", Path(tmp_path))
    _, call = make_client()
    original_response = upload_pdf(call, title="Versioned notes")
    assert original_response.status_code == 201
    original = original_response.json()["resource"]
    call("POST", f"/api/learning-resources/{original['id']}/publish")
    replacement = call(
        "POST", f"/api/learning-resources/{original['id']}/replace",
        data={
            "title": "Versioned notes", "description": "New edition",
            "resource_type": "study_material", "audience": "student,faculty",
        },
        files={"file": ("notes.pdf", b"%PDF-1.7\nversion two", "application/pdf")},
    )
    assert replacement.status_code == 201
    next_version = replacement.json()["resource"]
    assert next_version["version"] == 2
    assert call("POST", f"/api/learning-resources/{next_version['id']}/publish").status_code == 200
    assert fake_db.learning_resources.rows[0]["status"] == "archived"

    for index in range(12):
        fake_db.learning_resources.rows.append({
            "id": f"resource-{index}", "title": f"Resource {index}",
            "resource_type": "study_material", "category_id": None,
            "allocation_id": None, "audience": ["student"], "status": "published",
            "created_at": f"2026-01-{index + 1:02d}", "updated_at": "2026-01-01",
            "description": "", "file_name": None, "link_url": "https://example.edu",
        })
    page = call("GET", "/api/learning-resources", params={
        "tab": "all", "resource_type": "study_material", "page": 2, "page_size": 5,
    })
    assert page.status_code == 200
    assert page.json()["pagination"]["page"] == 2
    assert page.json()["pagination"]["page_size"] == 5
    assert len(page.json()["resources"]) == 5


def test_student_api_requires_approved_registration(make_client, fake_db):
    pending = student_user()
    pending["status"] = "pending_verification"
    _, call = make_client(role="student", user=pending)
    assert call("GET", "/api/learning-resources").status_code == 403
