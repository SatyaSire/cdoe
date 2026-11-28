# CDOE Student Hub — regression tests: auth, demo login, role isolation, registration, admin workflow, password recovery
import os
import uuid
import random
import pytest
import requests
from datetime import date, timedelta
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
PW = "Demo@1234"
DEMO = {
    "super_admin": "admin@cdoe.mu.ac.in",
    "approved_student": "aarav.rao@student.cdoe.mu.ac.in",
    "faculty": "neha.shah@faculty.cdoe.mu.ac.in",
    "representative": "rohan.mehta@student.cdoe.mu.ac.in",
    "pending_student": "priya.sharma@applicant.cdoe.mu.ac.in",
}

_mongo = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
CREATED_IDS = []


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def demo_token(role_id):
    r = requests.post(f"{API}/auth/demo-login", json={"role_id": role_id})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def rand_mobile():
    return "9" + "".join(random.choice("0123456789") for _ in range(9))


def reg_payload(**over):
    tag = uuid.uuid4().hex[:8]
    p = {
        "personal": {"full_name": "TEST Student", "date_of_birth": "1998-05-10", "gender": "Male",
                     "email": f"test_{tag}@example.com", "mobile": rand_mobile(), "country_code": "+91"},
        "academic": {"programme": "MSC-CS-MU-CDOE", "admission_year": "2026-28", "batch": "2026-28",
                     "semester": 1, "elective_code": "57751"},
        "account": {"password": "Test@12345", "confirm_password": "Test@12345", "accept_terms": True,
                    "accept_privacy": True, "accept_declaration": True},
    }
    for k, v in over.items():
        sec, field = k.split("__")
        p[sec][field] = v
    return p


def register_user(**over):
    p = reg_payload(**over)
    r = requests.post(f"{API}/auth/register", json=p)
    assert r.status_code == 200, r.text
    u = _mongo.users.find_one({"email": p["personal"]["email"]})
    CREATED_IDS.append(u["id"])
    return p, r.json(), u["id"]


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED_IDS:
        _mongo.users.delete_one({"id": uid, "is_demo": {"$ne": True}})
        _mongo.sessions.delete_many({"user_id": uid})
        _mongo.password_resets.delete_many({"user_id": uid})


# ---- Login ----
class TestLogin:
    @pytest.mark.parametrize("role_id,email", list(DEMO.items()))
    def test_password_login(self, role_id, email):
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": PW})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["token"] and d["user"]["email"] == email
        assert "password_hash" not in d["user"]
        # internal fields must not leak (login + /me)
        hidden = {"failed_attempts", "lock_until", "mobile_digits", "role_id", "password_hash", "_id", "jti"}
        assert not hidden & set(d["user"]), set(d["user"])
        me = requests.get(f"{API}/auth/me", headers=H(d["token"])).json()
        assert not hidden & set(me), set(me)

    def test_wrong_password_generic(self):
        r = requests.post(f"{API}/auth/login", json={"email": DEMO["approved_student"], "password": "Wrong@123"})
        assert r.status_code == 401
        assert r.json()["detail"]["message"] == "The email or password you entered is incorrect."
        r2 = requests.post(f"{API}/auth/login", json={"email": "nobody_x@example.com", "password": "Wrong@123"})
        assert r2.status_code == 401
        assert r2.json()["detail"]["message"] == r.json()["detail"]["message"]
        # reset failed counter
        assert requests.post(f"{API}/auth/login", json={"email": DEMO["approved_student"], "password": PW}).status_code == 200

    def test_lockout_after_5(self):
        p, _, _ = register_user()
        email = p["personal"]["email"]
        for _ in range(5):
            assert requests.post(f"{API}/auth/login", json={"email": email, "password": "Bad@1234x"}).status_code == 401
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": "Test@12345"})
        assert r.status_code == 429, r.text


# ---- Demo login ----
class TestDemoLogin:
    @pytest.mark.parametrize("role_id,ws", [("super_admin", "super_admin"), ("approved_student", "student"),
                                            ("faculty", "faculty"), ("representative", "representative"),
                                            ("pending_student", "student")])
    def test_demo_login(self, role_id, ws):
        r = requests.post(f"{API}/auth/demo-login", json={"role_id": role_id})
        assert r.status_code == 200
        d = r.json()
        assert d["demo"] is True and d["user"]["active_role"] == ws
        me = requests.get(f"{API}/auth/me", headers=H(d["token"]))
        assert me.status_code == 200 and me.json()["active_role"] == ws

    def test_demo_unknown(self):
        assert requests.post(f"{API}/auth/demo-login", json={"role_id": "xyz"}).status_code == 404


# ---- Role isolation ----
class TestRoleIsolation:
    def test_no_token(self):
        for ep in ["admin/dashboard", "student/dashboard", "faculty/dashboard", "auth/me"]:
            assert requests.get(f"{API}/{ep}").status_code == 401

    def test_student_forbidden(self):
        t = demo_token("approved_student")
        for ep in ["admin/dashboard", "faculty/dashboard", "representative/dashboard", "admin/registrations"]:
            assert requests.get(f"{API}/{ep}", headers=H(t)).status_code == 403, ep

    def test_faculty_forbidden(self):
        t = demo_token("faculty")
        assert requests.get(f"{API}/student/dashboard", headers=H(t)).status_code == 403
        assert requests.get(f"{API}/faculty/dashboard", headers=H(t)).status_code == 200

    def test_pending_student(self):
        t = demo_token("pending_student")
        r = requests.get(f"{API}/student/dashboard", headers=H(t))
        assert r.status_code == 403 and r.json()["detail"]["code"] == "NOT_APPROVED"
        s = requests.get(f"{API}/student/registration-status", headers=H(t))
        assert s.status_code == 200 and s.json()["status"] == "pending_verification"
        assert s.json()["reference_number"]

    def test_aarav_dashboard(self):
        r = requests.get(f"{API}/student/dashboard", headers=H(demo_token("approved_student")))
        assert r.status_code == 200
        d = r.json()
        assert d["subject_count"] == 5 and d["total_credits"] == 16

    def test_bad_token(self):
        assert requests.get(f"{API}/auth/me", headers=H("garbage")).status_code == 401

    def test_logout_revokes(self):
        t = demo_token("faculty")
        assert requests.post(f"{API}/auth/logout", headers=H(t)).status_code == 200
        assert requests.get(f"{API}/auth/me", headers=H(t)).status_code == 401


# ---- Academic config ----
class TestAcademic:
    def test_config_2026_s1(self):
        r = requests.get(f"{API}/academic/config", params={"admission_year": "2026-28", "semester": 1})
        d = r.json()
        assert d["configured"] is True
        assert [s["code"] for s in d["compulsory"]] == ["57711", "57721", "57731", "57791"]
        assert [s["code"] for s in d["electives"]] == ["57751", "57752", "57753"]

    def test_config_unconfigured(self):
        r = requests.get(f"{API}/academic/config", params={"admission_year": "2026-28", "semester": 3})
        assert r.status_code == 200 and r.json()["configured"] is False

    def test_meta(self):
        d = requests.get(f"{API}/academic/meta").json()
        assert d["demo_mode"] is True and "2026-28" in d["admission_years"]


# ---- Registration validation ----
class TestRegistration:
    def _err(self, **over):
        r = requests.post(f"{API}/auth/register", json=reg_payload(**over))
        assert r.status_code == 422, r.text
        return r.json()["detail"]["errors"]

    def test_valid_registration(self):
        p, d, uid = register_user()
        assert d["status"] == "pending_verification" and d["reference_number"].startswith("MU-CDOE-")
        u = _mongo.users.find_one({"id": uid})
        assert u["academic"]["enrollment"]["subject_count"] == 5
        assert u["academic"]["enrollment"]["total_credits"] == 16

    def test_duplicates(self):
        p, _, _ = register_user()
        e = self._err(personal__email=p["personal"]["email"])
        assert "email" in e
        e = self._err(personal__mobile=p["personal"]["mobile"])
        assert "mobile" in e

    def test_duplicate_email_case(self):
        p, _, _ = register_user()
        e = self._err(personal__email=p["personal"]["email"].upper())
        assert "email" in e

    def test_field_errors(self):
        assert "full_name" in self._err(personal__full_name="J0hn123")
        assert "date_of_birth" in self._err(personal__date_of_birth=(date.today() + timedelta(days=5)).isoformat())
        assert "mobile" in self._err(personal__mobile="12345")
        assert "password" in self._err(account__password="weakpass", account__confirm_password="weakpass")
        assert "confirm_password" in self._err(account__confirm_password="Other@12345")
        e = self._err(account__accept_terms=False, account__accept_privacy=False, account__accept_declaration=False)
        assert {"accept_terms", "accept_privacy", "accept_declaration"} <= set(e)
        assert "academic" in self._err(academic__elective_code="")
        assert "academic" in self._err(academic__elective_code="99999")


# ---- Admin workflow ----
class TestAdminWorkflow:
    def test_non_admin_403(self):
        _, _, uid = register_user()
        t = demo_token("approved_student")
        r = requests.post(f"{API}/admin/registrations/{uid}/action", json={"action": "approve"}, headers=H(t))
        assert r.status_code == 403

    def test_list_and_filter(self):
        _, _, uid = register_user()
        t = demo_token("super_admin")
        r = requests.get(f"{API}/admin/registrations", params={"status_filter": "pending_verification"}, headers=H(t))
        rows = r.json()["registrations"]
        assert any(x["id"] == uid for x in rows)
        assert all(x["status"] == "pending_verification" for x in rows)
        assert all("password_hash" not in x for x in rows)

    def test_lifecycle(self):
        p, _, uid = register_user()
        email, pw = p["personal"]["email"], "Test@12345"
        at = demo_token("super_admin")
        act = lambda a, m=None: requests.post(f"{API}/admin/registrations/{uid}/action",
                                              json={"action": a, "message": m}, headers=H(at))
        # request_info -> student resubmits
        assert act("request_info", "Upload ID").json()["status"] == "additional_info_required"
        st = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}).json()["token"]
        s = requests.get(f"{API}/student/registration-status", headers=H(st)).json()
        assert s["status"] == "additional_info_required" and s["admin_message"] == "Upload ID"
        r = requests.post(f"{API}/student/resubmit", headers=H(st))
        assert r.status_code == 200 and r.json()["status"] == "pending_verification"
        assert requests.post(f"{API}/student/resubmit", headers=H(st)).status_code == 400
        # approve -> dashboard
        assert act("approve").json()["status"] == "approved"
        st = requests.post(f"{API}/auth/login", json={"email": email, "password": pw}).json()["token"]
        d = requests.get(f"{API}/student/dashboard", headers=H(st))
        assert d.status_code == 200 and d.json()["total_credits"] == 16
        # suspend -> login blocked + session revoked
        assert act("suspend", "Hold").json()["status"] == "suspended"
        assert requests.get(f"{API}/auth/me", headers=H(st)).status_code == 401
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
        assert r.status_code == 403 and r.json()["detail"]["code"] == "ACCOUNT_SUSPENDED"
        # reinstate
        assert act("reinstate").json()["status"] == "approved"
        assert requests.post(f"{API}/auth/login", json={"email": email, "password": pw}).status_code == 200
        # approved -> reject is not an allowed transition now
        r = act("reject", "Not eligible")
        assert r.status_code == 409 and r.json()["detail"]["code"] == "INVALID_TRANSITION"
        assert act("bogus").status_code == 400

    def test_reject_then_approve(self):
        _, _, uid = register_user()
        at = demo_token("super_admin")
        act = lambda a, m=None: requests.post(f"{API}/admin/registrations/{uid}/action",
                                              json={"action": a, "message": m}, headers=H(at))
        assert act("reject", "Not eligible").json()["status"] == "rejected"
        assert act("suspend", "x").status_code == 409
        assert act("approve").json()["status"] == "approved"

    # Transition validation (409) on pending registrations
    @pytest.mark.parametrize("action", ["reinstate", "suspend"])
    def test_invalid_transition_on_pending(self, action):
        _, _, uid = register_user()
        at = demo_token("super_admin")
        r = requests.post(f"{API}/admin/registrations/{uid}/action",
                          json={"action": action, "message": "reason"}, headers=H(at))
        assert r.status_code == 409, r.text
        assert r.json()["detail"]["code"] == "INVALID_TRANSITION"
        assert _mongo.users.find_one({"id": uid})["status"] == "pending_verification"

    # Message required (422) for reject/request_info/suspend
    @pytest.mark.parametrize("action,msg", [("reject", None), ("request_info", ""), ("reject", "   ")])
    def test_message_required(self, action, msg):
        _, _, uid = register_user()
        at = demo_token("super_admin")
        r = requests.post(f"{API}/admin/registrations/{uid}/action",
                          json={"action": action, "message": msg}, headers=H(at))
        assert r.status_code == 422, r.text
        assert r.json()["detail"]["code"] == "VALIDATION"
        assert _mongo.users.find_one({"id": uid})["status"] == "pending_verification"

    def test_suspend_requires_message(self):
        _, _, uid = register_user()
        at = demo_token("super_admin")
        url = f"{API}/admin/registrations/{uid}/action"
        assert requests.post(url, json={"action": "approve"}, headers=H(at)).status_code == 200
        r = requests.post(url, json={"action": "suspend"}, headers=H(at))
        assert r.status_code == 422 and r.json()["detail"]["code"] == "VALIDATION"
        assert _mongo.users.find_one({"id": uid})["status"] == "approved"

    def test_action_unknown_student(self):
        at = demo_token("super_admin")
        r = requests.post(f"{API}/admin/registrations/nope/action", json={"action": "approve"}, headers=H(at))
        assert r.status_code == 404


# ---- Password recovery ----
class TestPasswordRecovery:
    def test_forgot_generic(self):
        p, _, _ = register_user()
        a = requests.post(f"{API}/auth/forgot-password", json={"email": "unknown_zz@example.com"})
        b = requests.post(f"{API}/auth/forgot-password", json={"email": p["personal"]["email"]})
        assert a.status_code == b.status_code == 200
        assert a.json()["message"] == b.json()["message"]

    def test_validate_bogus(self):
        r = requests.get(f"{API}/auth/reset-password/validate", params={"token": "bogus"})
        assert r.status_code == 200 and r.json()["valid"] is False

    def test_reset_bogus(self):
        r = requests.post(f"{API}/auth/reset-password",
                          json={"token": "bogus", "password": "New@12345", "confirm_password": "New@12345"})
        assert r.status_code == 400


# ---- Workspace switcher ----
class TestWorkspace:
    def test_switch(self):
        t = demo_token("super_admin")
        r = requests.post(f"{API}/auth/switch-workspace", json={"workspace": "student"}, headers=H(t))
        assert r.status_code == 200 and r.json()["active_role"] == "student"
        nt = r.json()["token"]
        assert requests.get(f"{API}/student/dashboard", headers=H(nt)).status_code == 200
        assert requests.get(f"{API}/admin/dashboard", headers=H(nt)).status_code == 403
        assert requests.get(f"{API}/auth/me", headers=H(t)).status_code == 401  # old revoked
        bad = requests.post(f"{API}/auth/switch-workspace", json={"workspace": "faculty"}, headers=H(nt))
        assert bad.status_code == 403
