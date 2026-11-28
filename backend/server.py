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
from pydantic import BaseModel, EmailStr
from pymongo import ASCENDING, IndexModel

from db import db, client
import academic_data as AC
from academic_data import build_enrollment, get_subject_config, STATUS
from auth_core import (
    hash_password, verify_password, create_session, revoke_session,
    get_current_user, require_roles, require_approved_student, public_user,
)
from email_service import send_email, build_reset_email
from seed import seed_demo_accounts, demo_enabled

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


# ============================ Meta / academic config ============================
@api.get("/")
async def root():
    return {"app": "CDOE Student Hub", "status": "ok"}


@api.get("/academic/meta")
async def academic_meta():
    return {
        "programme": AC.PROGRAMME,
        "admission_years": AC.ADMISSION_YEARS,
        "batches": AC.BATCHES,
        "semesters": AC.SEMESTERS,
        "genders": AC.GENDERS,
        "country_codes": AC.COUNTRY_CODES,
        "demo_mode": demo_enabled(),
    }


@api.get("/academic/config")
async def academic_config(admission_year: str = Query(...), semester: int = Query(...)):
    cfg = get_subject_config(admission_year, semester)
    if not cfg:
        return {"configured": False, "compulsory": [], "electives": [],
                "message": "No academic configuration exists for the selected admission year and semester."}
    total_compulsory = sum(s["credits"] for s in cfg["compulsory"])
    return {"configured": True, "compulsory": cfg["compulsory"], "electives": cfg["electives"],
            "compulsory_credits": total_compulsory}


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
    p, a, ac = payload.personal, payload.academic, payload.account
    errors = validate_personal(p)

    enrollment, aerr = build_enrollment(a.admission_year, a.semester, a.elective_code)
    if aerr:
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
        "id": str(uuid.uuid4()),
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
        "is_demo": False,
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
    await db.users.insert_one(user)
    return {"reference_number": ref, "status": STATUS["PENDING"], "email": email}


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
    return {
        "welcome": user.get("full_name"),
        "programme": AC.PROGRAMME["name"],
        "semester": academic.get("semester"),
        "batch": academic.get("batch"),
        "status": user.get("status"),
        "subject_count": enrollment.get("subject_count", 0),
        "total_credits": enrollment.get("total_credits", 0),
        "enrolled_subjects": enrollment.get("enrolled_subjects", []),
        "syllabus_progress": 0,
        "announcements": _demo_announcements(),
        "illustrative": True,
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
        "designation": fp.get("designation"),
        "assigned_subjects": fp.get("assigned_subjects", []),
        "pending_appointments": 0,
        "illustrative": True,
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
            "programmes": 1,
            "batches": len(AC.BATCHES),
        },
        "illustrative": True,
    }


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
    ],
    "sessions": [
        IndexModel([("jti", ASCENDING)], name="jti", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
    ],
    "password_resets": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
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
    await seed_demo_accounts()


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
