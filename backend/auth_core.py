"""Authentication core: password hashing, JWT, session validation, authz deps."""
import os
import uuid
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from db import db

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = "HS256"
ACCESS_TTL_MINUTES = 8 * 60  # 8h working session

bearer_scheme = HTTPBearer(auto_error=False)


# ---- Password hashing (bcrypt direct; avoids passlib/bcrypt version issues) ----
def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


# ---- JWT + sessions ----
async def create_session(user_id: str, workspace: str, demo: bool = False) -> str:
    jti = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=ACCESS_TTL_MINUTES)
    await db.sessions.insert_one({
        "jti": jti,
        "user_id": user_id,
        "created_at": now.isoformat(),
        "expires_at": expires.isoformat(),
    })
    payload = {
        "sub": user_id,
        "jti": jti,
        "ws": workspace,
        "demo": demo,
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)
    return token


async def revoke_session(jti: str) -> None:
    await db.sessions.delete_one({"jti": jti})


def _unauthorized(detail="Not authenticated", code="UNAUTHENTICATED"):
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED,
                         detail={"code": code, "message": detail})


async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    if not creds or not creds.credentials:
        raise _unauthorized()
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Session expired", "SESSION_EXPIRED")
    except jwt.PyJWTError:
        raise _unauthorized("Invalid session", "INVALID_TOKEN")

    jti = payload.get("jti")
    session = await db.sessions.find_one({"jti": jti}, {"_id": 0})
    if not session:
        raise _unauthorized("Session expired", "SESSION_EXPIRED")

    user = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0})
    if not user:
        raise _unauthorized("Account not found", "INVALID_TOKEN")

    # Re-derive identity/role/status from the source of truth, never from the token.
    active_role = payload.get("ws")
    if active_role not in user.get("roles", [user.get("role")]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail={"code": "ACCESS_DENIED", "message": "Workspace not authorized"})
    if user.get("role") == "faculty" and user.get("status") == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail={"code": "ACCOUNT_SUSPENDED", "message": "Account is suspended"})
    if not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail={"code": "ACCOUNT_INACTIVE", "message": "Account is inactive"})

    user["active_role"] = active_role
    user["demo"] = bool(payload.get("demo"))
    user["jti"] = jti
    return user


def require_roles(*roles):
    async def dep(user=Depends(get_current_user)):
        if user["active_role"] not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                detail={"code": "ACCESS_DENIED",
                                        "message": "You do not have permission to access this area."})
        return user
    return dep


async def require_approved_student(user=Depends(require_roles("student"))):
    """Student academic modules require an approved registration status."""
    if user.get("status") != "approved":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail={"code": "NOT_APPROVED",
                                    "message": "Your registration is not yet approved.",
                                    "status": user.get("status")})
    return user


def public_user(user: dict) -> dict:
    """Strip sensitive fields before returning a user to the client."""
    safe = {k: v for k, v in user.items() if k not in (
        "password_hash", "_id", "jti", "failed_attempts", "lock_until",
        "mobile_digits", "role_id", "demo_seed",
    )}
    return safe
