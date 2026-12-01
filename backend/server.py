"""CDOE Student Hub — FastAPI backend.

Auth, student registration, password recovery, demo login, role dashboards
and the minimum admin approval workflow.
"""
import os
import re
import uuid
import hashlib
import logging
from datetime import datetime, timezone, timedelta, date

from fastapi import FastAPI, APIRouter, Depends, HTTPException, Query
from starlette.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from pymongo import ASCENDING, IndexModel

from db import db, client
import academic_data as AC
from academic_data import STATUS
from auth_core import (
    hash_password, verify_password, create_session, revoke_session,
    get_current_user, require_roles, require_approved_student, public_user,
)
from email_service import send_email, build_reset_email
from seed import demo_enabled
from academic_routes import router as academic_admin_router
from subject_routes import router as subject_admin_router
from syllabus_routes import router as syllabus_admin_router
from faculty_assignment_routes import router as faculty_assignment_admin_router
from lecture_routes import router as lecture_router
from resource_routes import router as resource_router
from question_paper_routes import router as question_paper_router
from portal_routes import eligible_subjects, router as portal_router
from academic_service import (
    registration_configuration, seed_academic_structure,
    validate_registration_structure,
)
from subject_service import (
    build_enrollment_snapshot, faculty_subject_options, registration_subject_config,
    seed_subject_configuration, subject_for_assignment,
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

APP_BASE_URL = os.environ.get("APP_BASE_URL", "").rstrip("/")

app = FastAPI(title="CDOE Student Hub API")
api = APIRouter(prefix="/api")

NAME_RE = re.compile(r"^[A-Za-z][A-Za-z .'\-]{1,78}[A-Za-z.]$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_FAILED = 5
LOCK_MINUTES = 15


# ============================ Models ============================
class RegPersonal(BaseModel):
    full_name: str
    date_of_birth: str
    gender: str
    email: EmailStr
    mobile: str
    country_code: str = "+91"


class RegAcademic(BaseModel):
    programme: str
    admission_year: str
    batch: str
    semester: int
    elective_code: str


class RegAccount(BaseModel):
    password: str
    confirm_password: str
    accept_terms: bool
    accept_privacy: bool
    accept_declaration: bool


class RegisterPayload(BaseModel):
    personal: RegPersonal
    academic: RegAcademic
    account: RegAccount


class LoginPayload(BaseModel):
    email: str
    password: str


class DemoLoginPayload(BaseModel):
    role_id: str


class ForgotPayload(BaseModel):
    email: EmailStr


class ResetPayload(BaseModel):
    token: str
    password: str
    confirm_password: str


class SwitchPayload(BaseModel):
    workspace: str


class AdminActionPayload(BaseModel):
    action: str  # approve | reject | request_info | suspend | reinstate
    message: str | None = None


class FacultyPersonalPayload(BaseModel):
    full_name: str
    email: EmailStr
    mobile: str
    country_code: str = "+91"


class FacultyProfessionalPayload(BaseModel):
    faculty_id: str
    designation: str
    department: str
    qualification: str
    specialization: str
    professional_experience: str
    description: str | None = None


class FacultyAccountPayload(BaseModel):
    status: str = "inactive"
    role: str = "faculty"
    permissions: list[str] = Field(default_factory=list)


class FacultyCreatePayload(BaseModel):
    personal: FacultyPersonalPayload
    professional: FacultyProfessionalPayload
    account: FacultyAccountPayload


class FacultyUpdatePayload(BaseModel):
    personal: FacultyPersonalPayload
    professional: FacultyProfessionalPayload
    account: FacultyAccountPayload


class FacultyStatusPayload(BaseModel):
    status: str


class FacultyAssignmentPayload(BaseModel):
    subject_code: str
    admission_year: str
    batch: str
    semester: int
    status: str = "active"


# ============================ Helpers ============================
def _clean_name(name: str) -> str:
    return re.sub(r"\s+", " ", (name or "").strip())


def validate_personal(p: RegPersonal) -> dict:
    errors = {}
    name = _clean_name(p.full_name)
    if not name or not NAME_RE.match(name) or not re.search(r"[A-Za-z]", name):
        errors["full_name"] = "Enter a valid full name (letters only)."
    if not p.date_of_birth:
        errors["date_of_birth"] = "Date of birth is required."
    else:
        try:
            dob = date.fromisoformat(p.date_of_birth)
            if dob > date.today():
                errors["date_of_birth"] = "Date of birth cannot be in the future."
            elif dob > date.today().replace(year=date.today().year - 10):
                errors["date_of_birth"] = "Please enter a valid date of birth."
        except ValueError:
            errors["date_of_birth"] = "Enter a valid date."
    if p.gender not in AC.GENDERS:
        errors["gender"] = "Select a valid gender."
    if not EMAIL_RE.match(p.email or ""):
        errors["email"] = "Enter a valid email address."
    cc = next((c for c in AC.COUNTRY_CODES if c["code"] == p.country_code), None)
    digits = re.sub(r"\D", "", p.mobile or "")
    if not cc:
        errors["country_code"] = "Select a valid country code."
    elif len(digits) != cc["digits"]:
        errors["mobile"] = f"Mobile number must be {cc['digits']} digits for {p.country_code}."
    return errors


def validate_password(pw: str) -> str | None:
    if len(pw or "") < 8:
        return "Password must be at least 8 characters."
    checks = [bool(re.search(r"[a-z]", pw)), bool(re.search(r"[A-Z]", pw)),
              bool(re.search(r"\d", pw)), bool(re.search(r"[^A-Za-z0-9]", pw))]
    if sum(checks) < 3:
        return "Use a mix of uppercase, lowercase, numbers and symbols."
    return None


def _hash_token(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


def _now():
    return datetime.now(timezone.utc)


FACULTY_STATUSES = {"active", "inactive", "suspended"}
ASSIGNMENT_STATUSES = {"active", "inactive", "completed"}
FACULTY_PERMISSIONS = {
    "view_assigned_subjects", "manage_syllabus_progress", "manage_lecture_schedule",
    "upload_study_materials", "manage_appointments", "communicate_with_students",
}
SAFE_USER_PROJECTION = {
    "_id": 0, "password_hash": 0, "failed_attempts": 0, "lock_until": 0,
    "mobile_digits": 0, "role_id": 0,
}


def _faculty_status(user: dict) -> str:
    status = user.get("status")
    if status == "suspended":
        return "suspended"
    if not user.get("is_active", True) or status == "inactive":
        return "inactive"
    return "active"


def _public_faculty(user: dict) -> dict:
    safe = public_user(user)
    safe["account_status"] = _faculty_status(user)
    return safe


def _faculty_validation(payload: FacultyCreatePayload | FacultyUpdatePayload) -> tuple[dict, dict]:
    errors = {}
    personal = payload.personal
    professional = payload.professional
    account = payload.account
    full_name = _clean_name(personal.full_name)
    if not full_name or not NAME_RE.match(full_name):
        errors["full_name"] = "Enter a valid full name."
    country = next((c for c in AC.COUNTRY_CODES if c["code"] == personal.country_code), None)
    digits = re.sub(r"\D", "", personal.mobile or "")
    if not country:
        errors["country_code"] = "Select a valid country code."
    elif len(digits) != country["digits"]:
        errors["mobile"] = f"Mobile number must be {country['digits']} digits for {personal.country_code}."
    faculty_id = re.sub(r"\s+", "", professional.faculty_id or "").upper()
    if len(faculty_id) < 3 or len(faculty_id) > 30 or not re.match(r"^[A-Z0-9_-]+$", faculty_id):
        errors["faculty_id"] = "Use 3–30 letters, numbers, hyphens or underscores."
    for field in ("designation", "department", "qualification", "specialization", "professional_experience"):
        if not getattr(professional, field, "").strip():
            errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
    if account.status not in FACULTY_STATUSES:
        errors["status"] = "Select a valid account status."
    if account.role != "faculty":
        errors["role"] = "Faculty accounts must use the faculty role."
    invalid_permissions = set(account.permissions) - FACULTY_PERMISSIONS
    if invalid_permissions:
        errors["permissions"] = "One or more selected permissions are invalid."
    normalized = {
        "full_name": full_name,
        "email": str(personal.email).lower(),
        "mobile": personal.mobile.strip(),
        "mobile_digits": digits,
        "country_code": personal.country_code,
        "faculty_id": faculty_id,
    }
    return errors, normalized


# ============================ Meta / academic config ============================
@api.get("/")
async def root():
    return {"app": "CDOE Student Hub", "status": "ok"}


@api.get("/academic/meta")
async def academic_meta():
    managed = await registration_configuration()
    return {
        **managed,
        "genders": AC.GENDERS,
        "country_codes": AC.COUNTRY_CODES,
        "demo_mode": demo_enabled(),
    }


@api.get("/academic/config")
async def academic_config(admission_year: str = Query(...), semester: int = Query(...)):
    structure_error = await validate_registration_structure(
        AC.PROGRAMME["code"], admission_year, admission_year, semester)
    if structure_error:
        return {"configured": False, "compulsory": [], "electives": [],
                "message": structure_error}
    return await registration_subject_config(admission_year, semester)


@api.get("/auth/check-availability")
async def check_availability(email: str | None = None, mobile: str | None = None):
    out = {}
    if email:
        out["email_available"] = await db.users.find_one({"email": email.lower()}) is None
    if mobile:
        digits = re.sub(r"\D", "", mobile)
        out["mobile_available"] = await db.users.find_one({"mobile_digits": digits}) is None
    return out


# ============================ Registration ============================
@api.post("/auth/register")
async def register(payload: RegisterPayload):
    user = await create_student_registration(payload)
    return {
        "reference_number": user["reference_number"],
        "status": user["status"],
        "email": user["email"],
    }


async def create_student_registration(
    payload: RegisterPayload, *, user_id=None, is_demo=False, demo_seed=None,
):
    """Create a student through the same validated registration model as the API."""
    p, a, ac = payload.personal, payload.academic, payload.account
    errors = validate_personal(p)

    structure_error = await validate_registration_structure(
        a.programme, a.admission_year, a.batch, a.semester)
    if structure_error:
        errors["academic"] = structure_error
    enrollment, aerr = await build_enrollment_snapshot(
        a.admission_year, a.semester, a.elective_code)
    if aerr and "academic" not in errors:
        errors["academic"] = aerr

    pw_err = validate_password(ac.password)
    if pw_err:
        errors["password"] = pw_err
    if ac.password != ac.confirm_password:
        errors["confirm_password"] = "Passwords do not match."
    if not ac.accept_terms:
        errors["accept_terms"] = "You must accept the Terms and Conditions."
    if not ac.accept_privacy:
        errors["accept_privacy"] = "You must acknowledge the Privacy Policy."
    if not ac.accept_declaration:
        errors["accept_declaration"] = "You must accept the student declaration."

    email = p.email.lower()
    digits = re.sub(r"\D", "", p.mobile)
    if "email" not in errors and await db.users.find_one({"email": email}):
        errors["email"] = "An account with this email already exists."
    if "mobile" not in errors and await db.users.find_one({"mobile_digits": digits}):
        errors["mobile"] = "An account with this mobile number already exists."

    if errors:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})

    now = _now().isoformat()
    ref = "MU-CDOE-2026-" + str(uuid.uuid4().int % 900000 + 100000)
    user = {
        "id": user_id or str(uuid.uuid4()),
        "email": email,
        "full_name": _clean_name(p.full_name),
        "date_of_birth": p.date_of_birth,
        "gender": p.gender,
        "mobile": p.mobile,
        "mobile_digits": digits,
        "country_code": p.country_code,
        "role": "student",
        "roles": ["student"],
        "status": STATUS["PENDING"],
        "is_active": True,
        "is_demo": is_demo,
        "password_hash": hash_password(ac.password),
        "academic": {
            "programme": a.programme,
            "admission_year": a.admission_year,
            "batch": a.batch,
            "semester": a.semester,
            "elective_code": a.elective_code,
            "enrollment": enrollment,
        },
        "reference_number": ref,
        "admin_message": None,
        "created_at": now,
        "updated_at": now,
    }
    if demo_seed:
        user["demo_seed"] = demo_seed
    await db.users.insert_one(user)
    return user


# ============================ Login / Demo / Logout / Me ============================
async def _issue_login(user: dict, demo: bool = False):
    roles = user.get("roles", [user["role"]])
    workspace = "super_admin" if "super_admin" in roles else roles[0]
    token = await create_session(user["id"], workspace, demo=demo)
    return {
        "token": token,
        "user": public_user({**user, "active_role": workspace, "demo": demo}),
        "workspaces": roles,
        "demo": demo,
    }


@api.post("/auth/login")
async def login(payload: LoginPayload):
    email = (payload.email or "").strip().lower()
    generic = HTTPException(status_code=401, detail={"code": "INVALID_CREDENTIALS",
              "message": "The email or password you entered is incorrect."})
    if not email or not payload.password:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "message": "Email and password are required."})
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user:
        raise generic

    lock_until = user.get("lock_until")
    if lock_until and datetime.fromisoformat(lock_until) > _now():
        raise HTTPException(status_code=429, detail={"code": "TOO_MANY_ATTEMPTS",
              "message": "Too many failed attempts. Please try again in a few minutes."})

    if not verify_password(payload.password, user.get("password_hash", "")):
        failed = user.get("failed_attempts", 0) + 1
        upd = {"failed_attempts": failed}
        if failed >= MAX_FAILED:
            upd["lock_until"] = (_now() + timedelta(minutes=LOCK_MINUTES)).isoformat()
            upd["failed_attempts"] = 0
        await db.users.update_one({"id": user["id"]}, {"$set": upd})
        raise generic

    await db.users.update_one({"id": user["id"]}, {"$set": {"failed_attempts": 0, "lock_until": None}})

    if user["role"] == "faculty" and user.get("status") == "suspended":
        raise HTTPException(status_code=403, detail={"code": "ACCOUNT_SUSPENDED",
              "message": "Your faculty account is suspended. Please contact the CDOE administrator."})
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail={"code": "ACCOUNT_INACTIVE",
              "message": "Your account is inactive. Please contact the CDOE administrator."})
    if user["role"] == "student" and user.get("status") == STATUS["SUSPENDED"]:
        raise HTTPException(status_code=403, detail={"code": "ACCOUNT_SUSPENDED",
              "message": "Your account has an administrative hold.", "status": "suspended"})

    return await _issue_login(user)


@api.post("/auth/demo-login")
async def demo_login(payload: DemoLoginPayload):
    if not demo_enabled():
        raise HTTPException(status_code=403, detail={"code": "DEMO_DISABLED",
              "message": "Demo access is not available."})
    user = await db.users.find_one({"role_id": payload.role_id, "is_demo": True}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail={"code": "DEMO_NOT_FOUND",
              "message": "Demo account not found."})
    return await _issue_login(user, demo=True)


@api.post("/auth/logout")
async def logout(user=Depends(get_current_user)):
    await revoke_session(user["jti"])
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return {"user": public_user(user), "workspaces": user.get("roles", [user["role"]]),
            "active_role": user["active_role"], "demo": user.get("demo", False)}


@api.post("/auth/switch-workspace")
async def switch_workspace(payload: SwitchPayload, user=Depends(get_current_user)):
    if payload.workspace not in user.get("roles", []):
        raise HTTPException(status_code=403, detail={"code": "ACCESS_DENIED",
              "message": "You are not authorized for that workspace."})
    await revoke_session(user["jti"])
    token = await create_session(user["id"], payload.workspace, demo=user.get("demo", False))
    return {"token": token, "active_role": payload.workspace,
            "user": public_user({**user, "active_role": payload.workspace})}


# ============================ Password recovery ============================
@api.post("/auth/forgot-password")
async def forgot_password(payload: ForgotPayload):
    generic = {"message": "If an account exists for that email, a reset link has been sent."}
    email = payload.email.lower()
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or user.get("is_demo"):
        return generic
    raw = uuid.uuid4().hex + uuid.uuid4().hex
    await db.password_resets.insert_one({
        "token_hash": _hash_token(raw),
        "user_id": user["id"],
        "expires_at": (_now() + timedelta(minutes=60)).isoformat(),
        "used": False,
        "created_at": _now().isoformat(),
    })
    reset_url = f"{APP_BASE_URL}/reset-password?token={raw}"
    subject, html = build_reset_email(user["full_name"], reset_url)
    try:
        await send_email(to=user["email"], subject=subject, html=html)
    except HTTPException:
        logger.warning("Reset email send failed for %s", email)
    return generic


@api.get("/auth/reset-password/validate")
async def validate_reset(token: str = Query(...)):
    rec = await db.password_resets.find_one({"token_hash": _hash_token(token)}, {"_id": 0})
    if not rec:
        return {"valid": False, "reason": "invalid"}
    if rec["used"]:
        return {"valid": False, "reason": "used"}
    if datetime.fromisoformat(rec["expires_at"]) < _now():
        return {"valid": False, "reason": "expired"}
    return {"valid": True}


@api.post("/auth/reset-password")
async def reset_password(payload: ResetPayload):
    rec = await db.password_resets.find_one({"token_hash": _hash_token(payload.token)}, {"_id": 0})
    if not rec or rec["used"] or datetime.fromisoformat(rec["expires_at"]) < _now():
        raise HTTPException(status_code=400, detail={"code": "INVALID_TOKEN",
              "message": "This reset link is invalid or has expired."})
    if payload.password != payload.confirm_password:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "errors": {"confirm_password": "Passwords do not match."}})
    pw_err = validate_password(payload.password)
    if pw_err:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "errors": {"password": pw_err}})
    await db.users.update_one({"id": rec["user_id"]},
                              {"$set": {"password_hash": hash_password(payload.password),
                                        "updated_at": _now().isoformat()}})
    await db.password_resets.update_one({"token_hash": rec["token_hash"]}, {"$set": {"used": True}})
    await db.sessions.delete_many({"user_id": rec["user_id"]})
    return {"ok": True, "message": "Your password has been reset. Please sign in."}


# ============================ Student ============================
def _demo_announcements():
    return [
        {"id": "a1", "title": "Semester II internal assessment window opens", "date": "Illustrative", "tag": "Academics"},
        {"id": "a2", "title": "PCP schedule to be published for distance learners", "date": "Illustrative", "tag": "PCP"},
        {"id": "a3", "title": "Digital Library adds IEEE distributed systems collection", "date": "Illustrative", "tag": "Library"},
    ]


@api.get("/student/registration-status")
async def student_status(user=Depends(require_roles("student"))):
    return {
        "status": user.get("status"),
        "reference_number": user.get("reference_number"),
        "admin_message": user.get("admin_message"),
        "full_name": user.get("full_name"),
        "academic": user.get("academic"),
    }


@api.get("/student/dashboard")
async def student_dashboard(user=Depends(require_approved_student)):
    academic = user.get("academic") or {}
    enrollment = academic.get("enrollment") or {}
    programme = await db.programmes.find_one(
        {"code": academic.get("programme"), "status": {"$ne": "archived"}},
        {"_id": 0, "name": 1},
    ) if academic.get("programme") else None
    return {
        "welcome": user.get("full_name"),
        "programme": programme.get("name") if programme else None,
        "semester": academic.get("semester"),
        "batch": academic.get("batch"),
        "status": user.get("status"),
        "subject_count": enrollment.get("subject_count", 0),
        "total_credits": enrollment.get("total_credits", 0),
        "enrolled_subjects": enrollment.get("enrolled_subjects", []),
        "syllabus_progress": None,
        "announcements": [],
        "illustrative": False,
    }


@api.post("/student/resubmit")
async def student_resubmit(user=Depends(require_roles("student"))):
    if user.get("status") != STATUS["ADDITIONAL_INFO"]:
        raise HTTPException(status_code=400, detail={"code": "INVALID_STATE",
              "message": "Resubmission is only available when additional information was requested."})
    await db.users.update_one({"id": user["id"]},
          {"$set": {"status": STATUS["PENDING"], "admin_message": None, "updated_at": _now().isoformat()}})
    return {"ok": True, "status": STATUS["PENDING"]}


# ============================ Faculty / Representative ============================
@api.get("/faculty/dashboard")
async def faculty_dashboard(user=Depends(require_roles("faculty"))):
    fp = user.get("faculty_profile") or {}
    return {
        "welcome": user.get("full_name"),
        "faculty_id": fp.get("faculty_id"),
        "designation": fp.get("designation"),
        "department": fp.get("department"),
        "status": user.get("status"),
        "assigned_subjects": await eligible_subjects(user),
        "pending_appointments": None,
        "syllabus_coverage": None,
    }


@api.get("/representative/dashboard")
async def rep_dashboard(user=Depends(require_roles("representative"))):
    rp = user.get("rep_profile") or {}
    return {
        "welcome": user.get("full_name"),
        "batch": rp.get("batch"),
        "semester": rp.get("semester"),
        "announcements": _demo_announcements(),
        "illustrative": True,
    }


# ============================ Super Admin ============================
@api.get("/admin/dashboard")
async def admin_dashboard(user=Depends(require_roles("super_admin"))):
    total_students = await db.users.count_documents({"role": "student"})
    pending = await db.users.count_documents({"role": "student",
              "status": {"$in": [STATUS["PENDING"], STATUS["SUBMITTED"], STATUS["ADDITIONAL_INFO"]]}})
    faculty = await db.users.count_documents({"role": "faculty"})
    reps = await db.users.count_documents({"role": "representative"})
    return {
        "welcome": user.get("full_name"),
        "stats": {
            "total_students": total_students,
            "pending_registrations": pending,
            "faculty_accounts": faculty,
            "representative_accounts": reps,
            "programmes": await db.programmes.count_documents({"status": {"$ne": "archived"}}),
            "batches": await db.batches.count_documents({"status": {"$ne": "archived"}}),
        },
    }


@api.get("/admin/faculty/meta")
async def admin_faculty_meta(user=Depends(require_roles("super_admin"))):
    managed = await registration_configuration()
    subjects = await faculty_subject_options()
    designation_values = await db.users.distinct(
        "faculty_profile.designation", {"role": "faculty"})
    department_values = await db.users.distinct(
        "faculty_profile.department", {"role": "faculty"})
    return {
        "country_codes": AC.COUNTRY_CODES,
        "admission_years": managed["admission_years"],
        "batches": managed["batches"],
        "semesters": managed["semesters"],
        "subjects": subjects,
        "designations": sorted(v for v in designation_values if v),
        "departments": sorted(v for v in department_values if v),
        "account_statuses": sorted(FACULTY_STATUSES),
        "assignment_statuses": sorted(ASSIGNMENT_STATUSES),
        "permissions": sorted(FACULTY_PERMISSIONS),
    }


@api.get("/admin/faculty")
async def admin_faculty_list(search: str | None = Query(None),
                             designation: str | None = Query(None),
                             department: str | None = Query(None),
                             status_filter: str | None = Query(None),
                             page: int = Query(1, ge=1),
                             page_size: int = Query(10, ge=1, le=100),
                             user=Depends(require_roles("super_admin"))):
    query = {"role": "faculty"}
    if search and search.strip():
        term = re.escape(search.strip())
        query["$or"] = [
            {"full_name": {"$regex": term, "$options": "i"}},
            {"email": {"$regex": term, "$options": "i"}},
            {"faculty_profile.faculty_id": {"$regex": term, "$options": "i"}},
            {"reference_number": {"$regex": term, "$options": "i"}},
        ]
    if designation:
        query["faculty_profile.designation"] = designation
    if department:
        query["faculty_profile.department"] = department
    if status_filter:
        if status_filter not in FACULTY_STATUSES:
            raise HTTPException(status_code=422, detail={"code": "VALIDATION",
                  "message": "Invalid account status filter."})
        if status_filter == "suspended":
            query["status"] = "suspended"
        elif status_filter == "inactive":
            query["$and"] = [{"$or": [{"is_active": False}, {"status": "inactive"}]},
                             {"status": {"$ne": "suspended"}}]
        else:
            query["is_active"] = {"$ne": False}
            query["status"] = {"$nin": ["inactive", "suspended"]}
    total = await db.users.count_documents(query)
    cursor = (db.users.find(query, SAFE_USER_PROJECTION)
              .sort("created_at", -1).skip((page - 1) * page_size).limit(page_size))
    rows = [_public_faculty(row) async for row in cursor]
    pages = max(1, (total + page_size - 1) // page_size)
    return {
        "faculty": rows,
        "pagination": {"page": page, "page_size": page_size, "total": total, "pages": pages},
    }


@api.post("/admin/faculty", status_code=201)
async def admin_faculty_create(payload: FacultyCreatePayload,
                               user=Depends(require_roles("super_admin"))):
    errors, normalized = _faculty_validation(payload)
    if await db.users.find_one({"email": normalized["email"]}):
        errors["email"] = "An account with this email already exists."
    if await db.users.find_one({"faculty_profile.faculty_id": normalized["faculty_id"]}):
        errors["faculty_id"] = "This faculty ID is already in use."
    if normalized["mobile_digits"] and await db.users.find_one(
            {"mobile_digits": normalized["mobile_digits"]}):
        errors["mobile"] = "An account with this mobile number already exists."
    if errors:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})
    now = _now().isoformat()
    faculty_profile = {
        "faculty_id": normalized["faculty_id"],
        "designation": payload.professional.designation.strip(),
        "department": payload.professional.department.strip(),
        "qualification": payload.professional.qualification.strip(),
        "specialization": payload.professional.specialization.strip(),
        "professional_experience": payload.professional.professional_experience.strip(),
        "description": (payload.professional.description or "").strip() or None,
        "permissions": payload.account.permissions,
        "assignments": [],
        "assigned_subjects": [],
    }
    record = {
        "id": str(uuid.uuid4()),
        "email": normalized["email"],
        "full_name": normalized["full_name"],
        "mobile": normalized["mobile"],
        "mobile_digits": normalized["mobile_digits"],
        "country_code": normalized["country_code"],
        "role": "faculty",
        "roles": ["faculty"],
        "status": payload.account.status,
        "is_active": payload.account.status == "active",
        "is_demo": False,
        "reference_number": normalized["faculty_id"],
        "faculty_profile": faculty_profile,
        "created_at": now,
        "updated_at": now,
    }
    await db.users.insert_one(record)
    return {"faculty": _public_faculty(record)}


@api.get("/admin/faculty/{faculty_id}")
async def admin_faculty_profile(faculty_id: str,
                                user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one(
        {"id": faculty_id, "role": "faculty"}, SAFE_USER_PROJECTION)
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    return {"faculty": _public_faculty(target)}


@api.put("/admin/faculty/{faculty_id}")
async def admin_faculty_update(faculty_id: str, payload: FacultyUpdatePayload,
                               user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one({"id": faculty_id, "role": "faculty"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    errors, normalized = _faculty_validation(payload)
    if await db.users.find_one({"email": normalized["email"], "id": {"$ne": faculty_id}}):
        errors["email"] = "An account with this email already exists."
    if await db.users.find_one({"faculty_profile.faculty_id": normalized["faculty_id"],
                                "id": {"$ne": faculty_id}}):
        errors["faculty_id"] = "This faculty ID is already in use."
    if normalized["mobile_digits"] and await db.users.find_one(
            {"mobile_digits": normalized["mobile_digits"], "id": {"$ne": faculty_id}}):
        errors["mobile"] = "An account with this mobile number already exists."
    if errors:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})
    profile = target.get("faculty_profile") or {}
    profile.update({
        "faculty_id": normalized["faculty_id"],
        "designation": payload.professional.designation.strip(),
        "department": payload.professional.department.strip(),
        "qualification": payload.professional.qualification.strip(),
        "specialization": payload.professional.specialization.strip(),
        "professional_experience": payload.professional.professional_experience.strip(),
        "description": (payload.professional.description or "").strip() or None,
        "permissions": payload.account.permissions,
    })
    update = {
        "email": normalized["email"], "full_name": normalized["full_name"],
        "mobile": normalized["mobile"], "mobile_digits": normalized["mobile_digits"],
        "country_code": normalized["country_code"], "reference_number": normalized["faculty_id"],
        "faculty_profile": profile, "status": payload.account.status,
        "is_active": payload.account.status == "active", "updated_at": _now().isoformat(),
    }
    await db.users.update_one({"id": faculty_id}, {"$set": update})
    if payload.account.status != "active":
        await db.sessions.delete_many({"user_id": faculty_id})
    updated = {**target, **update}
    return {"faculty": _public_faculty(updated)}


@api.patch("/admin/faculty/{faculty_id}/status")
async def admin_faculty_status(faculty_id: str, payload: FacultyStatusPayload,
                               user=Depends(require_roles("super_admin"))):
    if payload.status not in FACULTY_STATUSES:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "message": "Invalid faculty account status."})
    target = await db.users.find_one({"id": faculty_id, "role": "faculty"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    current = _faculty_status(target)
    allowed = {
        "active": {"inactive", "suspended"},
        "inactive": {"active", "suspended"},
        "suspended": {"active"},
    }
    if payload.status == current or payload.status not in allowed[current]:
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION",
              "message": f"Cannot change a {current} account to {payload.status}."})
    update = {"status": payload.status, "is_active": payload.status == "active",
              "updated_at": _now().isoformat()}
    await db.users.update_one({"id": faculty_id}, {"$set": update})
    if payload.status != "active":
        await db.sessions.delete_many({"user_id": faculty_id})
    return {"ok": True, "status": payload.status}


async def _validate_assignment(payload: FacultyAssignmentPayload) -> tuple[dict | None, str | None]:
    structure_error = await validate_registration_structure(
        AC.PROGRAMME["code"], payload.admission_year, payload.batch, payload.semester)
    if structure_error:
        return None, structure_error
    if payload.status not in ASSIGNMENT_STATUSES:
        return None, "Select a valid assignment status."
    subject = await subject_for_assignment(
        payload.subject_code, payload.admission_year, payload.semester)
    if not subject:
        return None, "The selected subject is not configured for this batch and semester."
    return subject, None


async def _assignment_references(payload: FacultyAssignmentPayload):
    programme = await db.programmes.find_one(
        {"code": AC.PROGRAMME["code"], "status": {"$ne": "archived"}}, {"_id": 0})
    if not programme:
        return {}
    batch = await db.batches.find_one(
        {"programme_id": programme["id"], "code": payload.batch,
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not batch:
        return {}
    semester = await db.semesters.find_one(
        {"programme_id": programme["id"], "batch_id": batch["id"],
         "number": payload.semester, "status": {"$ne": "archived"}}, {"_id": 0})
    subject = await db.subjects.find_one(
        {"programme_id": programme["id"], "code": payload.subject_code,
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not semester or not subject:
        return {}
    allocation = await db.subject_allocations.find_one({
        "programme_id": programme["id"], "academic_year_id": batch["academic_year_id"],
        "batch_id": batch["id"], "semester_id": semester["id"],
        "subject_id": subject["id"], "status": "active",
    }, {"_id": 0})
    if not allocation:
        return {}
    return {
        "programme_id": programme["id"], "academic_year_id": batch["academic_year_id"],
        "batch_id": batch["id"], "semester_id": semester["id"],
        "subject_id": subject["id"], "allocation_id": allocation["id"],
    }


def _assignment_event(action, actor_id, before=None, after=None):
    return {"action": action, "actor_id": actor_id, "at": _now().isoformat(),
            "before": before, "after": after}


@api.post("/admin/faculty/{faculty_id}/assignments", status_code=201)
async def admin_faculty_assignment_create(faculty_id: str, payload: FacultyAssignmentPayload,
                                          user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one({"id": faculty_id, "role": "faculty"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    if _faculty_status(target) != "active":
        raise HTTPException(status_code=422, detail={"code": "INELIGIBLE_FACULTY",
              "message": "Select an active faculty member."})
    subject, error = await _validate_assignment(payload)
    if error:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "message": error})
    profile = target.get("faculty_profile") or {}
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    duplicate = any(a.get("status", "active") == "active" and
                    a.get("code") == payload.subject_code and
                    a.get("batch") == payload.batch and
                    int(a.get("semester", 0)) == payload.semester for a in assignments)
    if duplicate:
        raise HTTPException(status_code=409, detail={"code": "DUPLICATE_ASSIGNMENT",
              "message": "This faculty member already has that subject, batch and semester assignment."})
    now = _now().isoformat()
    refs = await _assignment_references(payload)
    assignment = {
        "id": str(uuid.uuid4()), "code": subject["code"], "name": subject["name"],
        "admission_year": payload.admission_year, "batch": payload.batch,
        "semester": payload.semester, "assignment_date": _now().date().isoformat(),
        **refs,
        "start_date": _now().date().isoformat(), "end_date": None,
        "status": payload.status, "created_at": now, "created_by": user["id"],
        "updated_at": now,
        "history": [_assignment_event("created", user["id"], after={
            "faculty_id": faculty_id, "allocation_id": refs.get("allocation_id"),
            "status": payload.status,
        })],
    }
    assignments.append(assignment)
    await db.users.update_one({"id": faculty_id}, {"$set": {
        "faculty_profile.assignments": assignments,
        "faculty_profile.assigned_subjects": assignments,
        "updated_at": _now().isoformat(),
    }})
    return {"assignment": assignment}


@api.put("/admin/faculty/{faculty_id}/assignments/{assignment_id}")
async def admin_faculty_assignment_update(faculty_id: str, assignment_id: str,
                                          payload: FacultyAssignmentPayload,
                                          user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one({"id": faculty_id, "role": "faculty"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    if _faculty_status(target) != "active":
        raise HTTPException(status_code=422, detail={"code": "INELIGIBLE_FACULTY",
              "message": "Select an active faculty member."})
    subject, error = await _validate_assignment(payload)
    if error:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "message": error})
    profile = target.get("faculty_profile") or {}
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    index = next((i for i, a in enumerate(assignments) if a.get("id") == assignment_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty assignment not found."})
    previous = assignments[index]
    current_status = previous.get("status", "active")
    if current_status != "active":
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION",
              "message": "Only active assignments can be updated."})
    if payload.status not in {"active", "inactive", "completed"}:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "message": "Select a valid assignment status."})
    duplicate = any(i != index and a.get("status", "active") == "active" and
                    a.get("code") == payload.subject_code and
                    a.get("batch") == payload.batch and
                    int(a.get("semester", 0)) == payload.semester
                    for i, a in enumerate(assignments))
    if duplicate:
        raise HTTPException(status_code=409, detail={"code": "DUPLICATE_ASSIGNMENT",
              "message": "This faculty member already has that subject, batch and semester assignment."})
    refs = await _assignment_references(payload)
    assignment = {
        **previous, **refs, "code": subject["code"], "name": subject["name"],
        "admission_year": payload.admission_year, "batch": payload.batch,
        "semester": payload.semester, "status": payload.status,
        "updated_at": _now().isoformat(),
        "history": [*previous.get("history", []), _assignment_event("updated", user["id"],
            before={"faculty_id": faculty_id, "allocation_id": previous.get("allocation_id"),
                    "status": previous.get("status", "active")},
            after={"faculty_id": faculty_id, "allocation_id": refs.get("allocation_id"),
                   "status": payload.status})],
    }
    assignments[index] = assignment
    await db.users.update_one({"id": faculty_id}, {"$set": {
        "faculty_profile.assignments": assignments,
        "faculty_profile.assigned_subjects": assignments,
        "updated_at": _now().isoformat(),
    }})
    return {"assignment": assignment}


@api.delete("/admin/faculty/{faculty_id}/assignments/{assignment_id}")
async def admin_faculty_assignment_remove(faculty_id: str, assignment_id: str,
                                          user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one({"id": faculty_id, "role": "faculty"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty member not found."})
    profile = target.get("faculty_profile") or {}
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    index = next((i for i, row in enumerate(assignments)
                  if row.get("id") == assignment_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND",
              "message": "Faculty assignment not found."})
    previous = assignments[index]
    if previous.get("status", "active") != "active":
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION",
              "message": "Only active assignments can be ended."})
    assignments[index] = {
        **previous, "status": "cancelled", "updated_at": _now().isoformat(),
        "history": [*previous.get("history", []), _assignment_event("cancelled", user["id"],
            before={"status": "active"}, after={"status": "cancelled"})],
    }
    await db.users.update_one({"id": faculty_id}, {"$set": {
        "faculty_profile.assignments": assignments,
        "faculty_profile.assigned_subjects": assignments,
        "updated_at": _now().isoformat(),
    }})
    return {"ok": True}


@api.get("/admin/registrations")
async def admin_registrations(status_filter: str | None = Query(None),
                              user=Depends(require_roles("super_admin"))):
    q = {"role": "student"}
    if status_filter:
        q["status"] = status_filter
    rows = await db.users.find(q, {"_id": 0, "password_hash": 0, "failed_attempts": 0,
                                   "lock_until": 0, "mobile_digits": 0}).sort("created_at", -1).to_list(200)
    return {"registrations": rows}


@api.post("/admin/registrations/{student_id}/action")
async def admin_action(student_id: str, payload: AdminActionPayload,
                       user=Depends(require_roles("super_admin"))):
    target = await db.users.find_one({"id": student_id, "role": "student"}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Student not found."})
    mapping = {
        "approve": STATUS["APPROVED"],
        "reject": STATUS["REJECTED"],
        "request_info": STATUS["ADDITIONAL_INFO"],
        "suspend": STATUS["SUSPENDED"],
        "reinstate": STATUS["APPROVED"],
    }
    if payload.action not in mapping:
        raise HTTPException(status_code=400, detail={"code": "BAD_ACTION", "message": "Unknown action."})
    allowed = {
        STATUS["PENDING"]: {"approve", "request_info", "reject"},
        STATUS["SUBMITTED"]: {"approve", "request_info", "reject"},
        STATUS["ADDITIONAL_INFO"]: {"approve", "reject"},
        STATUS["APPROVED"]: {"suspend"},
        STATUS["REJECTED"]: {"approve"},
        STATUS["SUSPENDED"]: {"reinstate"},
    }
    if payload.action not in allowed.get(target.get("status"), set()):
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION",
              "message": f"Cannot {payload.action.replace('_', ' ')} a registration in its current state."})
    if payload.action in ("reject", "request_info", "suspend") and not (payload.message or "").strip():
        raise HTTPException(status_code=422, detail={"code": "VALIDATION",
              "message": "A message to the student is required for this action."})
    new_status = mapping[payload.action]
    await db.users.update_one({"id": student_id},
          {"$set": {"status": new_status, "admin_message": payload.message,
                    "updated_at": _now().isoformat()}})
    await db.sessions.delete_many({"user_id": student_id})
    return {"ok": True, "status": new_status}


# ============================ App wiring ============================
api.include_router(academic_admin_router)
api.include_router(subject_admin_router)
api.include_router(syllabus_admin_router)
api.include_router(faculty_assignment_admin_router)
api.include_router(lecture_router)
api.include_router(resource_router)
api.include_router(question_paper_router)
api.include_router(portal_router)
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

INDEXES = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
        IndexModel([("mobile_digits", ASCENDING)], name="mobile_digits"),
        IndexModel([("role", ASCENDING)], name="role"),
        IndexModel([("status", ASCENDING)], name="status"),
        IndexModel([("role_id", ASCENDING)], name="role_id"),
        IndexModel([("faculty_profile.faculty_id", ASCENDING)], name="faculty_id",
                   unique=True, sparse=True),
    ],
    "sessions": [
        IndexModel([("jti", ASCENDING)], name="jti", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
    ],
    "password_resets": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
    ],
    "programmes": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("code", ASCENDING)], name="code", unique=True),
        IndexModel([("status", ASCENDING)], name="status"),
    ],
    "academic_years": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("name", ASCENDING)],
                   name="programme_year", unique=True),
        IndexModel([("status", ASCENDING)], name="status"),
    ],
    "batches": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("code", ASCENDING)],
                   name="programme_batch", unique=True),
        IndexModel([("academic_year_id", ASCENDING)], name="academic_year_id"),
    ],
    "semesters": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("batch_id", ASCENDING),
                    ("number", ASCENDING)], name="programme_batch_semester", unique=True),
        IndexModel([("batch_id", ASCENDING)], name="batch_id"),
    ],
    "subjects": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("code", ASCENDING)],
                   name="programme_subject_code", unique=True),
        IndexModel([("programme_id", ASCENDING), ("category", ASCENDING),
                    ("status", ASCENDING)], name="subject_filters"),
    ],
    "subject_allocations": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("academic_year_id", ASCENDING),
                    ("batch_id", ASCENDING), ("semester_id", ASCENDING),
                    ("subject_id", ASCENDING)], name="unique_subject_offering", unique=True),
        IndexModel([("batch_id", ASCENDING), ("semester_id", ASCENDING),
                    ("status", ASCENDING)], name="offering_status"),
    ],
    "elective_groups": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("programme_id", ASCENDING), ("academic_year_id", ASCENDING),
                    ("batch_id", ASCENDING), ("semester_id", ASCENDING),
                    ("name", ASCENDING)], name="unique_elective_group", unique=True),
    ],
    "syllabuses": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("allocation_id", ASCENDING), ("version", ASCENDING)],
                   name="offering_version", unique=True),
        IndexModel([("allocation_id", ASCENDING)], name="one_draft_per_offering",
                   unique=True, partialFilterExpression={"status": "draft"}),
        IndexModel([("allocation_id", ASCENDING), ("status", ASCENDING)],
                   name="offering_status"),
    ],
    "lecture_schedules": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("allocation_id", ASCENDING), ("status", ASCENDING),
                    ("scheduled_date", ASCENDING)], name="offering_status_date"),
        IndexModel([("faculty_id", ASCENDING), ("status", ASCENDING),
                    ("scheduled_date", ASCENDING)], name="faculty_status_date"),
        IndexModel([("batch_id", ASCENDING), ("status", ASCENDING),
                    ("scheduled_date", ASCENDING)], name="batch_status_date"),
        IndexModel([("subject_id", ASCENDING), ("status", ASCENDING),
                    ("scheduled_date", ASCENDING)], name="subject_status_date"),
        IndexModel([("status", ASCENDING), ("scheduled_date", ASCENDING),
                    ("start_time", ASCENDING)], name="schedule_date_status_start"),
    ],
    "lecture_deliveries": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("schedule_id", ASCENDING)], name="lecture_delivery", unique=True),
        IndexModel([("delivered_by_faculty_id", ASCENDING), ("actual_date", ASCENDING)],
                   name="delivery_faculty_date"),
    ],
    "learning_resources": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("status", ASCENDING), ("resource_type", ASCENDING),
                    ("created_at", -1)], name="resource_status_type_created"),
        IndexModel([("category_id", ASCENDING), ("status", ASCENDING)],
                   name="resource_category_status"),
        IndexModel([("programme_id", ASCENDING), ("batch_id", ASCENDING),
                    ("semester_id", ASCENDING), ("status", ASCENDING)],
                   name="resource_academic_scope"),
        IndexModel([("subject_id", ASCENDING), ("status", ASCENDING)],
                   name="resource_subject_status"),
        IndexModel([("allocation_id", ASCENDING), ("status", ASCENDING)],
                   name="resource_allocation_status"),
        IndexModel([("created_by", ASCENDING), ("status", ASCENDING)],
                   name="resource_creator_status"),
        IndexModel([("allocation_id", ASCENDING), ("sha256", ASCENDING),
                    ("status", ASCENDING)], name="resource_file_duplicate"),
        IndexModel([("allocation_id", ASCENDING), ("link_url", ASCENDING),
                    ("status", ASCENDING)], name="resource_link_duplicate"),
        IndexModel([("resource_family_id", ASCENDING), ("version", ASCENDING)],
                   name="resource_family_version", unique=True),
    ],
    "resource_categories": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("name_key", ASCENDING)], name="resource_category_name", unique=True),
        IndexModel([("status", ASCENDING), ("name", ASCENDING)],
                   name="resource_category_status_name"),
    ],
    "question_papers": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("family_id", ASCENDING), ("version", ASCENDING)],
                   name="question_paper_family_version", unique=True),
        IndexModel([("allocation_id", ASCENDING), ("is_current", ASCENDING),
                    ("status", ASCENDING)], name="question_paper_allocation_status"),
        IndexModel([("status", ASCENDING), ("is_current", ASCENDING),
                    ("created_at", -1)], name="question_paper_status_created"),
        IndexModel([("created_by", ASCENDING), ("status", ASCENDING),
                    ("is_current", ASCENDING)], name="question_paper_creator_status"),
        IndexModel([("programme_id", ASCENDING), ("academic_year_id", ASCENDING),
                    ("batch_id", ASCENDING), ("semester_id", ASCENDING),
                    ("subject_id", ASCENDING)], name="question_paper_academic_scope"),
    ],
}


async def ensure_indexes():
    for coll, models in INDEXES.items():
        for m in models:
            try:
                await db[coll].create_indexes([m])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", coll, m.document["name"], exc)


@app.on_event("startup")
async def on_startup():
    await ensure_indexes()
    await seed_academic_structure()
    await seed_subject_configuration()


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
