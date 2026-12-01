"""Faculty assignment references, legacy compatibility, and coverage calculations."""
from datetime import date, datetime, timezone

from db import db


def now_iso():
    return datetime.now(timezone.utc).isoformat()


async def allocation_context(allocation):
    if not allocation or allocation.get("status") != "active":
        return None
    programme = await db.programmes.find_one(
        {"id": allocation.get("programme_id"), "status": {"$ne": "archived"}}, {"_id": 0})
    year = await db.academic_years.find_one(
        {"id": allocation.get("academic_year_id"), "programme_id": allocation.get("programme_id"),
         "status": {"$ne": "archived"}}, {"_id": 0})
    batch = await db.batches.find_one(
        {"id": allocation.get("batch_id"), "programme_id": allocation.get("programme_id"),
         "academic_year_id": allocation.get("academic_year_id"),
         "status": {"$ne": "archived"}}, {"_id": 0})
    semester = await db.semesters.find_one(
        {"id": allocation.get("semester_id"), "programme_id": allocation.get("programme_id"),
         "batch_id": allocation.get("batch_id"), "status": {"$ne": "archived"}}, {"_id": 0})
    subject = await db.subjects.find_one(
        {"id": allocation.get("subject_id"), "programme_id": allocation.get("programme_id"),
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not all((programme, year, batch, semester, subject)):
        return None
    return {
        "allocation": allocation, "programme": programme, "academic_year": year,
        "batch": batch, "semester": semester, "subject": subject,
    }


async def active_offerings():
    allocations = await db.subject_allocations.find(
        {"status": "active"}, {"_id": 0}).sort(
            [("programme_id", 1), ("academic_year_id", 1), ("batch_id", 1),
             ("semester_id", 1), ("subject_id", 1)]).to_list(5000)
    contexts = []
    for allocation in allocations:
        context = await allocation_context(allocation)
        if context:
            contexts.append(context)
    return contexts


def faculty_is_active(faculty):
    return (
        faculty.get("role") == "faculty"
        and faculty.get("is_active", True) is not False
        and faculty.get("status") not in {"inactive", "suspended"}
    )


def _legacy_context(assignment, contexts):
    try:
        semester_number = int(assignment.get("semester", 0))
    except (TypeError, ValueError):
        return None
    matches = [
        context for context in contexts
        if context["subject"].get("code") == assignment.get("code")
        and context["batch"].get("code") == assignment.get("batch")
        and int(context["semester"].get("number", 0)) == semester_number
        and (not assignment.get("admission_year")
             or context["academic_year"].get("name") == assignment.get("admission_year")
             or context["batch"].get("code") == assignment.get("admission_year"))
    ]
    return matches[0] if len(matches) == 1 else None


def resolve_context(assignment, contexts):
    if assignment.get("allocation_id"):
        return next((row for row in contexts
                     if row["allocation"]["id"] == assignment["allocation_id"]), None)
    return _legacy_context(assignment, contexts)


def apply_filters(row, filters):
    allocation = row.get("allocation") or {}
    for key in ("programme_id", "academic_year_id", "batch_id", "semester_id"):
        if filters.get(key) and allocation.get(key) != filters[key]:
            return False
    if filters.get("allocation_id") and allocation.get("id") != filters["allocation_id"]:
        return False
    if filters.get("faculty_id") and row["faculty_id"] != filters["faculty_id"]:
        return False
    if filters.get("status_filter") and row["status"] != filters["status_filter"]:
        return False
    search = (filters.get("search") or "").strip().casefold()
    return not search or any(
        search in str(value or "").casefold()
        for value in (row["faculty_name"], row.get("subject_name"),
                      row.get("subject_code"), row.get("batch_name"),
                      row.get("programme_name"))
    )


def semester_sort_value(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


async def assignment_rows(filters=None, include_history=False):
    filters = filters or {}
    contexts = await active_offerings()
    faculty_rows = await db.users.find({"role": "faculty"}, {"_id": 0}).sort(
        "full_name", 1).to_list(10000)
    rows = []
    for faculty in faculty_rows:
        profile = faculty.get("faculty_profile") or {}
        assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
        for assignment in assignments:
            context = resolve_context(assignment, contexts)
            allocation = context["allocation"] if context else None
            row = {
                "id": assignment.get("id"),
                "faculty_id": faculty["id"],
                "faculty_name": faculty.get("full_name", "Unknown faculty"),
                "faculty_status": "active" if faculty_is_active(faculty) else "inactive",
                "allocation": allocation,
                "programme_id": allocation.get("programme_id") if allocation else None,
                "academic_year_id": allocation.get("academic_year_id") if allocation else None,
                "batch_id": allocation.get("batch_id") if allocation else None,
                "semester_id": allocation.get("semester_id") if allocation else None,
                "subject_id": allocation.get("subject_id") if allocation else None,
                "subject_name": context["subject"]["name"] if context else assignment.get("name"),
                "subject_code": context["subject"]["code"] if context else assignment.get("code"),
                "programme_name": context["programme"]["name"] if context else None,
                "academic_year_name": context["academic_year"]["name"] if context else assignment.get("admission_year"),
                "batch_name": context["batch"]["name"] if context else assignment.get("batch"),
                "batch_code": context["batch"]["code"] if context else assignment.get("batch"),
                "semester_number": context["semester"]["number"] if context else assignment.get("semester"),
                "status": assignment.get("status", "active"),
                "start_date": assignment.get("start_date") or assignment.get("assignment_date"),
                "end_date": assignment.get("end_date"),
                "created_at": assignment.get("created_at") or assignment.get("assignment_date"),
                "updated_at": assignment.get("updated_at"),
                "legacy": not bool(assignment.get("allocation_id")),
                "eligible": bool(context and faculty_is_active(faculty)),
                "history": assignment.get("history", []) if include_history else None,
            }
            if apply_filters(row, filters):
                rows.append(row)
    rows.sort(key=lambda row: (
        row.get("programme_name") or "", row.get("batch_name") or "",
        semester_sort_value(row.get("semester_number")), row.get("subject_code") or "",
        row["faculty_name"].casefold(),
    ))
    return rows, contexts


def assignment_is_current(row, today=None):
    today = today or date.today()
    if row["status"] != "active" or not row["eligible"] or not row.get("allocation"):
        return False
    try:
        start = date.fromisoformat(row["start_date"]) if row.get("start_date") else date.min
        end = date.fromisoformat(row["end_date"]) if row.get("end_date") else None
    except (TypeError, ValueError):
        return False
    return start <= today and (end is None or end >= today)


def current_coverage(rows, contexts):
    current = [row for row in rows if assignment_is_current(row)]
    covered_ids = {row["allocation"]["id"] for row in current}
    by_faculty = {}
    workload = {}
    for row in current:
        by_faculty[row["faculty_id"]] = by_faculty.get(row["faculty_id"], 0) + 1
        workload.setdefault(row["faculty_id"], {
            "faculty_id": row["faculty_id"], "faculty_name": row["faculty_name"],
            "active_assignment_count": 0, "subjects": [],
        })
        workload[row["faculty_id"]]["active_assignment_count"] += 1
        workload[row["faculty_id"]]["subjects"].append(
            f'{row.get("subject_code") or "Unknown subject"} · {row.get("batch_name") or "Unknown batch"} · '
            f'Sem {row.get("semester_number") or "—"}'
        )
    allocations = [
        {
            "id": context["allocation"]["id"],
            "programme_id": context["allocation"]["programme_id"],
            "programme_name": context["programme"]["name"],
            "academic_year_id": context["allocation"]["academic_year_id"],
            "academic_year_name": context["academic_year"]["name"],
            "batch_id": context["allocation"]["batch_id"],
            "batch_name": context["batch"]["name"],
            "batch_code": context["batch"]["code"],
            "semester_id": context["allocation"]["semester_id"],
            "semester_number": context["semester"]["number"],
            "subject_id": context["subject"]["id"],
            "subject_name": context["subject"]["name"],
            "subject_code": context["subject"]["code"],
            "covered": context["allocation"]["id"] in covered_ids,
            "faculty": [
                {"id": row["faculty_id"], "name": row["faculty_name"]}
                for row in current if row["allocation"]["id"] == context["allocation"]["id"]
            ],
        }
        for context in contexts
    ]
    return {
        "total_subject_allocations": len(allocations),
        "assigned_subject_allocations": sum(row["covered"] for row in allocations),
        "unassigned_subject_allocations": sum(not row["covered"] for row in allocations),
        "active_assignments": len(current),
        "faculty_with_multiple_assignments": sum(count > 1 for count in by_faculty.values()),
        "faculty_workload": sorted(
            workload.values(), key=lambda row: row["faculty_name"].casefold()),
        "coverage_percentage": round(
            100 * sum(row["covered"] for row in allocations) / len(allocations), 1
        ) if allocations else 0,
    }, allocations
