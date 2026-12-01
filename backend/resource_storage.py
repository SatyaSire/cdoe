"""Local development storage for resource uploads."""
import hashlib
import logging
import os
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile

logger = logging.getLogger(__name__)
STORAGE_ROOT = Path(os.environ.get(
    "RESOURCE_STORAGE_DIR", Path(__file__).parent / "storage" / "resources"
)).resolve()
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
ALLOWED_TYPES = {
    ".pdf": {"application/pdf"},
    ".txt": {"text/plain"},
    ".md": {"text/markdown", "text/plain"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".gif": {"image/gif"},
    ".webp": {"image/webp"},
    ".pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
    ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
}
SAFE_KEY = re.compile(r"^[0-9a-f]{32}\.(?:pdf|txt|md|png|jpg|jpeg|gif|webp|pptx|docx)$")


def safe_original_name(value):
    name = Path(str(value or "").replace("\\", "/")).name
    name = "".join(char for char in name if char.isprintable() and char not in "/\\")
    return name[:160] or "resource"


def _validate_signature(extension, sample):
    signatures = {
        ".pdf": sample.startswith(b"%PDF-"),
        ".png": sample.startswith(b"\x89PNG\r\n\x1a\n"),
        ".jpg": sample.startswith(b"\xff\xd8\xff"),
        ".jpeg": sample.startswith(b"\xff\xd8\xff"),
        ".gif": sample.startswith((b"GIF87a", b"GIF89a")),
        ".webp": len(sample) >= 12 and sample[:4] == b"RIFF" and sample[8:12] == b"WEBP",
        ".pptx": sample.startswith(b"PK\x03\x04"),
        ".docx": sample.startswith(b"PK\x03\x04"),
    }
    if extension in signatures:
        return signatures[extension]
    if extension in {".txt", ".md"}:
        try:
            sample.decode("utf-8")
            return True
        except UnicodeDecodeError:
            return False
    return False


def _remove_temp_file(path):
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Unable to clean a temporary resource upload")


def resolve_storage_key(storage_key):
    if not SAFE_KEY.fullmatch(str(storage_key or "")):
        raise HTTPException(status_code=404, detail={
            "code": "RESOURCE_FILE_NOT_FOUND", "message": "Resource file not found.",
        })
    path = (STORAGE_ROOT / storage_key).resolve()
    if path.parent != STORAGE_ROOT:
        raise HTTPException(status_code=404, detail={
            "code": "RESOURCE_FILE_NOT_FOUND", "message": "Resource file not found.",
        })
    return path


async def store_upload(upload: UploadFile):
    temporary = None
    try:
        original_name = safe_original_name(upload.filename)
        extension = Path(original_name).suffix.lower()
        allowed_mimes = ALLOWED_TYPES.get(extension)
        if not allowed_mimes:
            raise HTTPException(status_code=422, detail={
                "code": "INVALID_FILE_TYPE", "message": "Choose a permitted PDF, text, image, DOCX, or PPTX file.",
            })
        declared_mime = (upload.content_type or "").split(";", 1)[0].strip().lower()
        if declared_mime not in allowed_mimes | {"application/octet-stream"}:
            raise HTTPException(status_code=422, detail={
                "code": "INVALID_FILE_TYPE", "message": "The file extension and MIME type do not match.",
            })

        key = f"{uuid.uuid4().hex}{extension}"
        STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
        destination = resolve_storage_key(key)
        temporary = STORAGE_ROOT / f".{uuid.uuid4().hex}.upload"
        size = 0
        digest = hashlib.sha256()
        sample = bytearray()
        with temporary.open("xb") as target:
            while chunk := await upload.read(64 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail={
                        "code": "FILE_TOO_LARGE",
                        "message": f"Files must be {MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller.",
                    })
                if len(sample) < 8192:
                    sample.extend(chunk[:8192 - len(sample)])
                digest.update(chunk)
                target.write(chunk)
        if size == 0:
            raise HTTPException(status_code=422, detail={
                "code": "EMPTY_FILE", "message": "The selected file is empty.",
            })
        if not _validate_signature(extension, bytes(sample)):
            raise HTTPException(status_code=422, detail={
                "code": "INVALID_FILE_CONTENT", "message": "The selected file content does not match its type.",
            })
        temporary.replace(destination)
    except HTTPException:
        if temporary:
            _remove_temp_file(temporary)
        raise
    except OSError as exc:
        if temporary:
            _remove_temp_file(temporary)
        logger.exception("Unable to persist a resource upload")
        raise HTTPException(status_code=503, detail={
            "code": "STORAGE_UNAVAILABLE", "message": "Resource storage is unavailable.",
        }) from exc
    except Exception as exc:
        if temporary:
            _remove_temp_file(temporary)
        logger.exception("Unexpected resource upload failure")
        raise HTTPException(status_code=503, detail={
            "code": "STORAGE_UNAVAILABLE", "message": "Resource storage could not process the upload.",
        }) from exc
    finally:
        await upload.close()
    return {
        "storage_key": key, "file_name": original_name, "file_size": size,
        "mime_type": declared_mime if declared_mime != "application/octet-stream" else sorted(allowed_mimes)[0],
        "sha256": digest.hexdigest(),
    }


def remove_file(storage_key):
    path = resolve_storage_key(storage_key)
    path.unlink(missing_ok=True)


def file_exists(storage_key):
    return resolve_storage_key(storage_key).is_file()
