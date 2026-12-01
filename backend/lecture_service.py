"""Lecture schedule validation and reporting helpers."""
from datetime import date, datetime


LECTURE_STATUSES = {"scheduled", "completed", "cancelled"}
DELIVERY_MODES = {"in_person", "online"}


def minutes_since_midnight(value):
    try:
        parsed = datetime.strptime(value, "%H:%M")
    except (TypeError, ValueError):
        return None
    return parsed.hour * 60 + parsed.minute


def valid_time_range(start_time, end_time):
    start = minutes_since_midnight(start_time)
    end = minutes_since_midnight(end_time)
    return start is not None and end is not None and end > start


def intervals_overlap(start_a, end_a, start_b, end_b):
    return start_a < end_b and start_b < end_a


def conflict_messages(candidate, existing_rows, exclude_id=None):
    start = minutes_since_midnight(candidate["start_time"])
    end = minutes_since_midnight(candidate["end_time"])
    conflicts = []
    seen = set()
    for existing in existing_rows:
        if existing.get("id") == exclude_id or existing.get("status") != "scheduled":
            continue
        if existing.get("scheduled_date") != candidate["scheduled_date"]:
            continue
        other_start = minutes_since_midnight(existing.get("start_time"))
        other_end = minutes_since_midnight(existing.get("end_time"))
        if other_start is None or other_end is None:
            continue
        if not intervals_overlap(start, end, other_start, other_end):
            continue
        resources = []
        if existing.get("faculty_id") == candidate["faculty_id"]:
            resources.append(("faculty", existing.get("faculty_name") or "Faculty"))
        if existing.get("batch_id") == candidate["batch_id"]:
            resources.append(("batch", existing.get("batch_name") or "Batch"))
        for kind, label in resources:
            key = (kind, existing.get("id"))
            if key in seen:
                continue
            seen.add(key)
            conflicts.append({
                "kind": kind,
                "lecture_id": existing.get("id"),
                "message": (
                    f"{label} already has {existing.get('subject_name') or 'a lecture'} "
                    f"scheduled on {existing['scheduled_date']} from "
                    f"{existing['start_time']} to {existing['end_time']}."
                ),
            })
    return conflicts


def date_is_current_or_future(value):
    return value >= date.today()


def occurrence_matches(row, query):
    for field in (
        "programme_id", "academic_year_id", "batch_id", "semester_id",
        "allocation_id", "subject_id", "faculty_id", "status",
    ):
        if query.get(field) and row.get(field) != query[field]:
            return False
    start = query.get("date_from")
    end = query.get("date_to")
    if start and row["scheduled_date"] < start.isoformat():
        return False
    if end and row["scheduled_date"] > end.isoformat():
        return False
    search = (query.get("search") or "").strip().casefold()
    return not search or any(
        search in str(row.get(field) or "").casefold()
        for field in ("title", "subject_name", "subject_code", "faculty_name", "batch_name")
    )


def coverage_summary(schedules, deliveries):
    delivery_by_schedule = {row["schedule_id"]: row for row in deliveries}
    scheduled = [row for row in schedules if row.get("status") == "scheduled"]
    completed = [row for row in schedules if row.get("status") == "completed"]
    cancelled = [row for row in schedules if row.get("status") == "cancelled"]
    today = date.today().isoformat()
    upcoming = [row for row in scheduled if row.get("scheduled_date", "") > today]
    today_rows = [row for row in schedules if row.get("scheduled_date") == today]
    by_subject = {}
    by_faculty = {}
    by_batch = {}
    actual_minutes = 0
    faculty_conflicts = 0
    batch_conflicts = 0
    for index, row in enumerate(scheduled):
        conflicts = conflict_messages(row, scheduled[index + 1:])
        faculty_conflicts += sum(entry["kind"] == "faculty" for entry in conflicts)
        batch_conflicts += sum(entry["kind"] == "batch" for entry in conflicts)
    for schedule in completed:
        delivery = delivery_by_schedule.get(schedule["id"])
        if not delivery:
            continue
        actual_minutes += delivery.get("duration_minutes", 0)
        for group, key, label in (
            (by_subject, "subject_id", "subject_name"),
            (by_faculty, "faculty_id", "faculty_name"),
            (by_batch, "batch_id", "batch_name"),
        ):
            identifier = schedule.get(key)
            if not identifier:
                continue
            item = group.setdefault(identifier, {
                "id": identifier, "name": schedule.get(label) or "Unknown",
                "completed_lectures": 0, "actual_minutes": 0,
            })
            item["completed_lectures"] += 1
            item["actual_minutes"] += delivery.get("duration_minutes", 0)
    def group_rows(values):
        return sorted(values.values(), key=lambda row: row["name"].casefold())

    return {
        "today_scheduled": sum(row.get("status") == "scheduled" for row in today_rows),
        "upcoming_scheduled": len(upcoming),
        "completed_lectures": sum(row["id"] in delivery_by_schedule for row in completed),
        "cancelled_lectures": len(cancelled),
        "rescheduled_lectures": sum(
            any(entry.get("action") == "rescheduled" for entry in row.get("history", []))
            for row in schedules
        ),
        "faculty_conflict_count": faculty_conflicts,
        "batch_conflict_count": batch_conflicts,
        "scheduled_lectures": len(scheduled),
        "total_lectures": len(schedules),
        "actual_teaching_hours": round(actual_minutes / 60, 2),
        "subject_delivery": group_rows(by_subject),
        "faculty_delivery": group_rows(by_faculty),
        "batch_delivery": group_rows(by_batch),
    }
