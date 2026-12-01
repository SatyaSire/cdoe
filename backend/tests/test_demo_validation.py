import asyncio
import copy

import seeds.validation as validation
import faculty_assignment_service
import question_paper_service
import resource_service


def test_validator_is_read_only(fake_db, monkeypatch):
    monkeypatch.setattr(validation, "db", fake_db)
    monkeypatch.setattr(faculty_assignment_service, "db", fake_db)
    monkeypatch.setattr(question_paper_service, "db", fake_db)
    monkeypatch.setattr(resource_service, "db", fake_db)

    async def index_information():
        return {"_id_": {"key": [("_id", 1)]}}

    for collection_name in (
        "users", "subject_allocations", "syllabuses",
        "learning_resources", "question_papers", "lecture_schedules",
    ):
        monkeypatch.setattr(
            fake_db[collection_name], "index_information",
            index_information, raising=False)

    before = copy.deepcopy({
        name: collection.rows for name, collection in fake_db.collections.items()
    })

    report = asyncio.run(validation.validate_demo_dataset())

    after = {
        name: collection.rows for name, collection in fake_db.collections.items()
    }
    assert report.failed
    assert before == after
    assert report.unsupported
