from syllabus_service import hierarchy_metrics


def test_structural_metrics_count_active_hierarchy_and_hours():
    syllabus = {
        "units": [{
            "title": "Unit 1", "description": "Foundations", "learning_objectives": ["Explain"],
            "estimated_teaching_hours": 3, "status": "active",
            "chapters": [{
                "title": "Chapter 1", "description": "Introduction",
                "learning_objectives": ["Define"], "estimated_teaching_hours": 2,
                "status": "active", "topics": [{
                    "title": "Core concepts", "description": "Overview",
                    "learning_objectives": ["Identify"], "estimated_teaching_hours": 1,
                    "status": "active", "subtopics": [{
                        "title": "Definitions", "description": "Terms", "status": "active",
                    }],
                }],
            }],
        }, {
            "title": "Archived unit", "status": "archived", "estimated_teaching_hours": 8,
            "chapters": [],
        }],
    }

    assert hierarchy_metrics(syllabus) == {
        "total_units": 1,
        "total_chapters": 1,
        "total_topics": 1,
        "total_subtopics": 1,
        "estimated_teaching_hours": 6,
        "structural_completion_percentage": 100,
    }


def test_super_admin_can_create_draft_and_duplicate_offering_is_rejected(fake_db, make_client):
    _, call = make_client()
    payload = {
        "title": "CS101 Syllabus",
        "description": "Introductory course",
        "allocation_id": "a1",
        "effective_academic_year_id": "y1",
        "effective_date": "2025-07-01",
    }

    created = call("POST", "/api/admin/syllabuses", json=payload)
    assert created.status_code == 201
    assert created.json()["syllabus"]["version"] == 1
    assert created.json()["syllabus"]["status"] == "draft"

    duplicate = call("POST", "/api/admin/syllabuses", json=payload)
    assert duplicate.status_code == 409


def test_non_admin_cannot_access_syllabus_api(fake_db, make_client):
    _, call = make_client(role="student")

    response = call("GET", "/api/admin/syllabuses")

    assert response.status_code == 403


def test_published_version_is_immutable_and_new_draft_is_versioned(fake_db, make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/syllabuses", json={
        "title": "CS101 Syllabus",
        "description": "",
        "allocation_id": "a1",
        "effective_academic_year_id": "y1",
        "effective_date": "2025-07-01",
    }).json()["syllabus"]
    call("POST", f"/api/admin/syllabuses/{created['id']}/units", json={
        "number": 1, "title": "Foundations", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    })

    published = call("PATCH", f"/api/admin/syllabuses/{created['id']}/publish")
    assert published.status_code == 200
    edited = call("PUT", f"/api/admin/syllabuses/{created['id']}", json={
        "title": "Changed", "description": "", "effective_academic_year_id": "y1",
        "effective_date": "2025-07-01",
    })
    assert edited.status_code == 409

    next_version = call("POST", f"/api/admin/syllabuses/{created['id']}/versions")
    assert next_version.status_code == 201
    assert next_version.json()["syllabus"]["version"] == 2
    second_draft = call("POST", f"/api/admin/syllabuses/{created['id']}/versions")
    assert second_draft.status_code == 409


def test_archival_preserves_version_in_readable_history(fake_db, make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/syllabuses", json={
        "title": "CS101 Syllabus", "allocation_id": "a1",
        "effective_academic_year_id": "y1", "effective_date": "2025-07-01",
    }).json()["syllabus"]

    archived = call("PATCH", f"/api/admin/syllabuses/{created['id']}/archive")
    detail = call("GET", f"/api/admin/syllabuses/{created['id']}")
    history = call("GET", f"/api/admin/syllabuses/{created['id']}/versions")

    assert archived.status_code == 200
    assert detail.json()["syllabus"]["status"] == "archived"
    assert history.json()["versions"][0]["id"] == created["id"]


def test_draft_metadata_and_structure_can_be_edited(fake_db, make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/syllabuses", json={
        "title": "CS101 Syllabus", "description": "",
        "allocation_id": "a1", "effective_academic_year_id": "y1",
        "effective_date": "2025-07-01",
    }).json()["syllabus"]
    updated = call("PUT", f"/api/admin/syllabuses/{created['id']}", json={
        "title": "Revised CS101 Syllabus", "description": "Updated details",
        "effective_academic_year_id": "y1", "effective_date": "2025-07-15",
    })
    assert updated.status_code == 200
    assert updated.json()["syllabus"]["title"] == "Revised CS101 Syllabus"

    unit = call("POST", f"/api/admin/syllabuses/{created['id']}/units", json={
        "number": 1, "title": "Foundations", "description": "",
        "learning_objectives": ["Explain key terms"], "estimated_teaching_hours": 2,
        "display_order": 0,
    }).json()["syllabus"]["units"][0]
    changed = call("PUT", f"/api/admin/syllabuses/{created['id']}/units/{unit['id']}", json={
        "number": 1, "title": "Core Foundations", "description": "Updated",
        "learning_objectives": ["Explain key terms"], "estimated_teaching_hours": 3,
        "display_order": 0,
    })
    assert changed.status_code == 200
    assert changed.json()["syllabus"]["units"][0]["title"] == "Core Foundations"


def test_duplicate_unit_and_chapter_numbers_are_rejected(fake_db, make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/syllabuses", json={
        "title": "CS101 Syllabus", "allocation_id": "a1",
        "effective_academic_year_id": "y1", "effective_date": "2025-07-01",
    }).json()["syllabus"]
    unit_payload = {
        "number": 1, "title": "Foundations", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    }
    unit = call("POST", f"/api/admin/syllabuses/{created['id']}/units", json=unit_payload)
    assert unit.status_code == 201
    duplicate_unit = call("POST", f"/api/admin/syllabuses/{created['id']}/units", json=unit_payload)
    assert duplicate_unit.status_code == 422

    chapter_payload = {
        "number": 1, "title": "Introduction", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    }
    chapter = call("POST", f"/api/admin/syllabuses/{created['id']}/units/{unit.json()['syllabus']['units'][0]['id']}/chapters", json=chapter_payload)
    assert chapter.status_code == 201
    duplicate_chapter = call("POST", f"/api/admin/syllabuses/{created['id']}/units/{unit.json()['syllabus']['units'][0]['id']}/chapters", json=chapter_payload)
    assert duplicate_chapter.status_code == 422


def test_hierarchy_crud_reorder_archive_restore_and_allocation_protection(fake_db, make_client):
    _, call = make_client()
    created = call("POST", "/api/admin/syllabuses", json={
        "title": "CS101 Syllabus", "allocation_id": "a1",
        "effective_academic_year_id": "y1", "effective_date": "2025-07-01",
    }).json()["syllabus"]
    syllabus_id = created["id"]

    first = call("POST", f"/api/admin/syllabuses/{syllabus_id}/units", json={
        "number": 1, "title": "Foundations", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    }).json()["syllabus"]["units"][0]
    second = call("POST", f"/api/admin/syllabuses/{syllabus_id}/units", json={
        "number": 2, "title": "Applications", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 1,
    }).json()["syllabus"]["units"][1]
    reordered = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/units/reorder",
                     json={"ids": [second["id"], first["id"]]})
    assert [unit["id"] for unit in reordered.json()["syllabus"]["units"]] == [second["id"], first["id"]]

    chapter_payload = {
        "number": 1, "title": "Introduction", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    }
    chapter = call("POST", f"/api/admin/syllabuses/{syllabus_id}/units/{first['id']}/chapters",
                   json=chapter_payload).json()["syllabus"]["units"][1]["chapters"][0]
    second_chapter_payload = {**chapter_payload, "number": 2, "title": "Applications", "display_order": 1}
    second_chapter = call("POST", f"/api/admin/syllabuses/{syllabus_id}/units/{first['id']}/chapters",
                          json=second_chapter_payload).json()["syllabus"]["units"][1]["chapters"][1]
    chapter_order = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/units/{first['id']}/chapters/reorder",
                         json={"ids": [second_chapter["id"], chapter["id"]]})
    assert [row["id"] for row in chapter_order.json()["syllabus"]["units"][1]["chapters"]] == [second_chapter["id"], chapter["id"]]

    topic_payload = {
        "title": "Key concepts", "description": "",
        "learning_objectives": [], "estimated_teaching_hours": 1, "display_order": 0,
    }
    topic = call("POST", f"/api/admin/syllabuses/{syllabus_id}/chapters/{chapter['id']}/topics",
                 json=topic_payload).json()["syllabus"]["units"][1]["chapters"][1]["topics"][0]
    second_topic_payload = {**topic_payload, "title": "Advanced concepts", "display_order": 1}
    second_topic = call("POST", f"/api/admin/syllabuses/{syllabus_id}/chapters/{chapter['id']}/topics",
                        json=second_topic_payload).json()["syllabus"]["units"][1]["chapters"][1]["topics"][1]
    topic_order = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/chapters/{chapter['id']}/topics/reorder",
                       json={"ids": [second_topic["id"], topic["id"]]})
    assert [row["id"] for row in topic_order.json()["syllabus"]["units"][1]["chapters"][1]["topics"]] == [second_topic["id"], topic["id"]]
    topic_edit = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/topics/{topic['id']}", json={
        **topic_payload, "title": "Edited key concepts",
    })
    assert topic_edit.status_code == 200

    subtopic_payload = {
        "title": "Definitions", "description": "", "display_order": 0,
    }
    subtopic = call("POST", f"/api/admin/syllabuses/{syllabus_id}/topics/{topic['id']}/subtopics",
                    json=subtopic_payload).json()["syllabus"]["units"][1]["chapters"][1]["topics"][1]["subtopics"][0]
    second_subtopic = call("POST", f"/api/admin/syllabuses/{syllabus_id}/topics/{topic['id']}/subtopics",
                           json={**subtopic_payload, "title": "Applications", "display_order": 1})
    second_subtopic = second_subtopic.json()["syllabus"]["units"][1]["chapters"][1]["topics"][1]["subtopics"][1]
    assert subtopic["parent_topic_id"] == topic["id"]
    subtopic_order = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/topics/{topic['id']}/subtopics/reorder",
                          json={"ids": [second_subtopic["id"], subtopic["id"]]})
    assert [row["id"] for row in subtopic_order.json()["syllabus"]["units"][1]["chapters"][1]["topics"][1]["subtopics"]] == [second_subtopic["id"], subtopic["id"]]
    subtopic_edit = call("PUT", f"/api/admin/syllabuses/{syllabus_id}/subtopics/{subtopic['id']}", json={
        **subtopic_payload, "title": "Edited definitions",
    })
    assert subtopic_edit.status_code == 200

    archived = call("PATCH", f"/api/admin/syllabuses/{syllabus_id}/units/{first['id']}/status",
                    json={"status": "archived"})
    assert archived.status_code == 200
    restored = call("PATCH", f"/api/admin/syllabuses/{syllabus_id}/units/{first['id']}/status",
                    json={"status": "active"})
    assert restored.status_code == 200
    archived_subtopic = call("PATCH", f"/api/admin/syllabuses/{syllabus_id}/subtopics/{subtopic['id']}/status",
                             json={"status": "archived"})
    assert archived_subtopic.status_code == 200
    restored_subtopic = call("PATCH", f"/api/admin/syllabuses/{syllabus_id}/subtopics/{subtopic['id']}/status",
                             json={"status": "active"})
    assert restored_subtopic.status_code == 200

    allocation = call("DELETE", "/api/admin/subjects/allocations/a1")
    assert allocation.status_code == 409
