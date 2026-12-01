"""Legacy-compatible academic defaults and immutable migration configuration.

Programme, academic-year, batch and semester records are seeded from these
defaults into MongoDB and managed there at runtime. SUBJECT_CONFIG is retained
only as an immutable migration/fallback source for historical compatibility.
"""

PROGRAMME = {
    "code": "MSC-CS-MU-CDOE",
    "name": "M.Sc. Computer Science — University of Mumbai CDOE",
    "short_name": "M.Sc. Computer Science",
    "institution": "University of Mumbai",
    "department": "Centre for Distance and Online Education (CDOE)",
}

# Admission years double as batch labels for this programme.
ADMISSION_YEARS = ["2024-26", "2025-27", "2026-28"]
BATCHES = ["2024-26", "2025-27", "2026-28"]
SEMESTERS = [1, 2, 3, 4]

ACADEMIC_STRUCTURE_SEED = {
    "programmes": [{
        "id": "programme-msc-cs-mu-cdoe",
        "name": PROGRAMME["name"],
        "code": PROGRAMME["code"],
        "short_name": PROGRAMME["short_name"],
        "institution": PROGRAMME["institution"],
        "department": PROGRAMME["department"],
        "description": "Postgraduate computer science programme delivered by the University of Mumbai CDOE.",
        "duration": "2 years",
        "total_semesters": 4,
        "total_credits": None,
        "status": "active",
    }],
    "academic_years": [
        {"id": "academic-year-2024-26", "name": "2024-26", "start_date": "2024-07-01", "end_date": "2025-06-30", "programme_id": "programme-msc-cs-mu-cdoe", "status": "completed", "is_current": False},
        {"id": "academic-year-2025-27", "name": "2025-27", "start_date": "2025-07-01", "end_date": "2026-06-30", "programme_id": "programme-msc-cs-mu-cdoe", "status": "active", "is_current": True},
        {"id": "academic-year-2026-28", "name": "2026-28", "start_date": "2026-07-01", "end_date": "2027-06-30", "programme_id": "programme-msc-cs-mu-cdoe", "status": "upcoming", "is_current": False},
    ],
    "batches": [
        {"id": "batch-2024-26", "name": "2024-26", "code": "2024-26", "programme_id": "programme-msc-cs-mu-cdoe", "academic_year_id": "academic-year-2024-26", "admission_year": "2024-26", "start_date": "2024-07-01", "expected_completion_date": "2026-06-30", "status": "active", "description": "M.Sc. Computer Science admission cohort 2024-26."},
        {"id": "batch-2025-27", "name": "2025-27", "code": "2025-27", "programme_id": "programme-msc-cs-mu-cdoe", "academic_year_id": "academic-year-2025-27", "admission_year": "2025-27", "start_date": "2025-07-01", "expected_completion_date": "2027-06-30", "status": "active", "description": "M.Sc. Computer Science admission cohort 2025-27."},
        {"id": "batch-2026-28", "name": "2026-28", "code": "2026-28", "programme_id": "programme-msc-cs-mu-cdoe", "academic_year_id": "academic-year-2026-28", "admission_year": "2026-28", "start_date": "2026-07-01", "expected_completion_date": "2028-06-30", "status": "upcoming", "description": "M.Sc. Computer Science admission cohort 2026-28."},
    ],
}

_SEMESTER_DATES = {
    "2024-26": [("2024-07-01", "2024-12-31"), ("2025-01-01", "2025-06-30"), ("2025-07-01", "2025-12-31"), ("2026-01-01", "2026-06-30")],
    "2025-27": [("2025-07-01", "2025-12-31"), ("2026-01-01", "2026-06-30"), ("2026-07-01", "2026-12-31"), ("2027-01-01", "2027-06-30")],
    "2026-28": [("2026-07-01", "2026-12-31"), ("2027-01-01", "2027-06-30"), ("2027-07-01", "2027-12-31"), ("2028-01-01", "2028-06-30")],
}

ACADEMIC_STRUCTURE_SEED["semesters"] = [
    {
        "id": f"semester-{batch}-{number}",
        "number": number,
        "name": f"Semester {number}",
        "programme_id": "programme-msc-cs-mu-cdoe",
        "batch_id": f"batch-{batch}",
        "start_date": _SEMESTER_DATES[batch][number - 1][0],
        "end_date": _SEMESTER_DATES[batch][number - 1][1],
        "status": ("active" if batch == "2025-27" and number == 2 else
                   "completed" if batch == "2024-26" and number <= 3 else
                   "upcoming"),
        "is_current": batch == "2025-27" and number == 2,
    }
    for batch in BATCHES for number in SEMESTERS
]

GENDERS = ["Female", "Male", "Non-binary", "Prefer not to say", "Other"]

COUNTRY_CODES = [
    {"code": "+91", "label": "India (+91)", "digits": 10},
    {"code": "+1", "label": "USA / Canada (+1)", "digits": 10},
    {"code": "+44", "label": "United Kingdom (+44)", "digits": 10},
    {"code": "+971", "label": "UAE (+971)", "digits": 9},
    {"code": "+65", "label": "Singapore (+65)", "digits": 8},
]

# Immutable subject migration source keyed by (admission_year, semester).
# Do not edit existing values: runtime configuration is managed in MongoDB.
SUBJECT_CONFIG = {
    ("2024-26", 1): {
        "compulsory": [
            {"code": "57711", "name": "Applied Signal & Image Processing", "credits": 4},
            {"code": "57721", "name": "Software Defined Networking", "credits": 4},
            {"code": "57731", "name": "Principles of Compiler Design", "credits": 2},
            {"code": "57791", "name": "Research Methodology", "credits": 4},
        ],
        "electives": [
            {"code": "57751", "name": "NoSQL Technologies", "credits": 2},
            {"code": "57752", "name": "Robotics", "credits": 2},
            {"code": "57753", "name": "UI/UX Design", "credits": 2},
        ],
    },
    ("2024-26", 2): {
        "compulsory": [
            {"code": "57811", "name": "Advanced Database Systems", "credits": 4},
            {"code": "57821", "name": "Cloud Computing & Virtualization", "credits": 4},
            {"code": "57831", "name": "Machine Learning", "credits": 4},
            {"code": "57891", "name": "Project Work — Phase I", "credits": 2},
        ],
        "electives": [
            {"code": "57851", "name": "NoSQL Databases", "credits": 2},
            {"code": "57852", "name": "Natural Language Processing", "credits": 2},
            {"code": "57853", "name": "Blockchain Technologies", "credits": 2},
        ],
    },
    ("2025-27", 1): {
        "compulsory": [
            {"code": "57711", "name": "Applied Signal & Image Processing", "credits": 4},
            {"code": "57721", "name": "Software Defined Networking", "credits": 4},
            {"code": "57731", "name": "Principles of Compiler Design", "credits": 2},
            {"code": "57791", "name": "Research Methodology", "credits": 4},
        ],
        "electives": [
            {"code": "57751", "name": "NoSQL Technologies", "credits": 2},
            {"code": "57752", "name": "Robotics", "credits": 2},
            {"code": "57753", "name": "UI/UX Design", "credits": 2},
        ],
    },
    ("2026-28", 1): {
        "compulsory": [
            {"code": "57711", "name": "Applied Signal & Image Processing", "credits": 4},
            {"code": "57721", "name": "Software Defined Networking", "credits": 4},
            {"code": "57731", "name": "Principles of Compiler Design", "credits": 2},
            {"code": "57791", "name": "Research Methodology", "credits": 4},
        ],
        "electives": [
            {"code": "57751", "name": "NoSQL Technologies", "credits": 2},
            {"code": "57752", "name": "Robotics", "credits": 2},
            {"code": "57753", "name": "UI/UX Design", "credits": 2},
        ],
    },
}


def get_subject_config(admission_year: str, semester: int):
    """Return {compulsory, electives} for the slot, or None if not configured."""
    return SUBJECT_CONFIG.get((admission_year, int(semester)))


def build_enrollment(admission_year: str, semester: int, elective_code: str):
    """Validate + assemble the enrolled subjects for a student.

    Returns (enrollment_dict, error_string). error_string is None on success.
    """
    cfg = get_subject_config(admission_year, semester)
    if not cfg:
        return None, "No academic configuration exists for the selected admission year and semester."
    electives = cfg["electives"]
    chosen = next((e for e in electives if e["code"] == elective_code), None)
    if not chosen:
        return None, "Please select a valid elective subject for this semester."
    enrolled = list(cfg["compulsory"]) + [dict(chosen, elective=True)]
    total_credits = sum(s["credits"] for s in enrolled)
    enrollment = {
        "compulsory": cfg["compulsory"],
        "elective": chosen,
        "enrolled_subjects": enrolled,
        "subject_count": len(enrolled),
        "total_credits": total_credits,
    }
    return enrollment, None


# Registration status lifecycle
STATUS = {
    "DRAFT": "draft",
    "SUBMITTED": "submitted",
    "PENDING": "pending_verification",
    "ADDITIONAL_INFO": "additional_info_required",
    "APPROVED": "approved",
    "REJECTED": "rejected",
    "SUSPENDED": "suspended",
}

ROLES = ["super_admin", "student", "faculty", "representative"]

# ---------------------------------------------------------------------------
# Demo accounts (development/testing fixtures). Seeded only when DEMO_MODE is on.
# Passwords are seeded via DEMO_PASSWORD. These are NOT real credentials.
# ---------------------------------------------------------------------------
DEMO_PASSWORD = "Demo@1234"

DEMO_ACCOUNTS = [
    {
        "role_id": "super_admin",
        "email": "admin@cdoe.mu.ac.in",
        "full_name": "Platform Administrator",
        "role": "super_admin",
        # Admin also holds an independently-approved student workspace to
        # demonstrate the workspace switcher.
        "roles": ["super_admin", "student"],
        "status": "approved",
        "description": "Complete platform administration workspace — users, registrations, academics and settings.",
        "academic": {
            "admission_year": "2024-26",
            "batch": "2024-26",
            "semester": 2,
            "elective_code": "57851",
        },
    },
    {
        "role_id": "approved_student",
        "email": "aarav.rao@student.cdoe.mu.ac.in",
        "full_name": "Aarav Rao",
        "role": "student",
        "roles": ["student"],
        "status": "approved",
        "description": "Approved M.Sc. CS student. Full student academic workspace.",
        "academic": {
            "admission_year": "2024-26",
            "batch": "2024-26",
            "semester": 2,
            "elective_code": "57851",  # NoSQL Databases
        },
    },
    {
        "role_id": "faculty",
        "email": "neha.shah@faculty.cdoe.mu.ac.in",
        "full_name": "Prof. Neha Shah",
        "mobile": "9876500003",
        "role": "faculty",
        "roles": ["faculty"],
        "status": "approved",
        "description": "Faculty workspace limited to assigned subjects and faculty permissions.",
        "faculty_profile": {
            "faculty_id": "FAC-2026-001",
            "assigned_subjects": [
                {
                    "id": "demo-faculty-assignment-1",
                    "code": "57811",
                    "name": "Advanced Database Systems",
                    "admission_year": "2024-26",
                    "semester": 2,
                    "batch": "2024-26",
                    "assignment_date": "2026-01-15",
                    "status": "active",
                },
            ],
            "assignments": [
                {
                    "id": "demo-faculty-assignment-1",
                    "code": "57811",
                    "name": "Advanced Database Systems",
                    "admission_year": "2024-26",
                    "semester": 2,
                    "batch": "2024-26",
                    "assignment_date": "2026-01-15",
                    "status": "active",
                },
            ],
            "designation": "Assistant Professor",
            "department": "Computer Science",
            "qualification": "Ph.D. in Computer Science",
            "specialization": "Database Systems",
            "professional_experience": "8 years",
            "description": "Faculty member for postgraduate computer science programmes.",
            "permissions": [
                "view_assigned_subjects",
                "manage_syllabus_progress",
                "manage_lecture_schedule",
                "upload_study_materials",
            ],
        },
    },
    {
        "role_id": "representative",
        "email": "rohan.mehta@student.cdoe.mu.ac.in",
        "full_name": "Rohan Mehta",
        "role": "representative",
        "roles": ["representative"],
        "status": "approved",
        "description": "Student representative workspace — limited batch-related functions.",
        "rep_profile": {"batch": "2024-26", "semester": 2},
        "academic": {
            "admission_year": "2024-26",
            "batch": "2024-26",
            "semester": 2,
            "elective_code": "57851",
        },
    },
    {
        "role_id": "pending_student",
        "email": "priya.sharma@applicant.cdoe.mu.ac.in",
        "full_name": "Priya Sharma",
        "role": "student",
        "roles": ["student"],
        "status": "pending_verification",
        "description": "Pending-approval applicant. Can view registration status only, no academic access.",
        "academic": {
            "admission_year": "2026-28",
            "batch": "2026-28",
            "semester": 1,
            "elective_code": "57752",
        },
    },
]
