import io
import os
import uuid
import zipfile
from pathlib import Path
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.http import FileResponse, Http404
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DOCUMENT_EXTENSIONS = {".pdf", ".docx", ".pptx", ".xlsx", ".zip", ".mp4"}
CONTRACT_EXTENSIONS = IMAGE_EXTENSIONS | {".pdf"}
SUBMISSION_EXTENSIONS = IMAGE_EXTENSIONS | DOCUMENT_EXTENSIONS


def get_protected_storage():
    return FileSystemStorage(location=str(settings.PROTECTED_MEDIA_ROOT))


def _detect_magic_mime(header: bytes, ext: str) -> str | None:
    if len(header) < 4:
        return None
    # Reject executables and scripts explicitly
    if header.startswith(b"MZ") or header.startswith(b"\x7fELF") or header.startswith(b"#!"):
        return "application/x-executable"
    stripped = header.lstrip().lower()
    if stripped.startswith(b"<svg") or b"<svg" in stripped[:256] or stripped.startswith(b"<script"):
        return "image/svg+xml"

    if header.startswith(b"%PDF-"):
        return "application/pdf"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp"
    if header[:2] == b"PK":
        return "application/zip"
    if len(header) >= 12 and header[4:8] == b"ftyp":
        return "video/mp4"
    return None


def validate_uploaded_file(uploaded_file, allowed_extensions: set[str], max_bytes: int, strip_exif: bool = True):
    """Validate file size, extension, real magic bytes, and optionally strip image EXIF."""
    if uploaded_file.size > max_bytes:
        max_mb = round(max_bytes / (1024 * 1024), 1)
        raise ValidationError(f"حجم الملف يتجاوز الحد المسموح ({max_mb} MB).")

    ext = Path(uploaded_file.name).suffix.lower()
    if ext not in allowed_extensions:
        raise ValidationError(f"امتداد الملف غير مسموح: {ext}")

    pos = uploaded_file.tell() if hasattr(uploaded_file, "tell") else 0
    uploaded_file.seek(0)
    header = uploaded_file.read(512)
    uploaded_file.seek(pos)

    detected = _detect_magic_mime(header, ext)
    if detected in {"application/x-executable", "image/svg+xml"} or detected is None:
        raise ValidationError("نوع الملف الحقيقي غير مسموح أو تالف.")

    expected_map = {
        ".pdf": {"application/pdf"},
        ".png": {"image/png"},
        ".jpg": {"image/jpeg"},
        ".jpeg": {"image/jpeg"},
        ".webp": {"image/webp"},
        ".zip": {"application/zip"},
        ".docx": {"application/zip"},
        ".pptx": {"application/zip"},
        ".xlsx": {"application/zip"},
        ".mp4": {"video/mp4"},
    }
    if detected not in expected_map.get(ext, set()):
        raise ValidationError("محتوى الملف لا يطابق الامتداد المرفوع.")

    if ext in {".docx", ".pptx", ".xlsx"}:
        uploaded_file.seek(0)
        if not zipfile.is_zipfile(uploaded_file):
            raise ValidationError("ملف المستند غير صالح.")
        uploaded_file.seek(0)

    if ext in IMAGE_EXTENSIONS:
        try:
            uploaded_file.seek(0)
            img = Image.open(uploaded_file)
            img.verify()
            uploaded_file.seek(0)
            if strip_exif:
                img = Image.open(uploaded_file)
                img = ImageOps.exif_transpose(img)
                clean_io = io.BytesIO()
                fmt = "JPEG" if ext in {".jpg", ".jpeg"} else ext.lstrip(".").upper()
                if fmt == "JPEG" and img.mode in ("RGBA", "P"):
                    img = img.convert("RGB")
                img.save(clean_io, format=fmt)
                clean_bytes = clean_io.getvalue()
                return clean_bytes, ext
        except Exception as exc:
            raise ValidationError("ملف الصورة تالف أو غير صالح.") from exc

    uploaded_file.seek(0)
    return uploaded_file.read(), ext


def save_protected_file(uploaded_file, subdir: str, allowed_extensions: set[str], max_bytes: int, strip_exif: bool = True) -> tuple[str, str]:
    """Validate and save file with randomized UUID filename inside PROTECTED_MEDIA_ROOT."""
    content, ext = validate_uploaded_file(uploaded_file, allowed_extensions, max_bytes, strip_exif=strip_exif)
    random_name = f"{uuid.uuid4().hex}{ext}"
    rel_path = f"{subdir.strip('/')}/{random_name}"
    dest = Path(settings.PROTECTED_MEDIA_ROOT) / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(dest, "wb") as f:
        f.write(content)
    return rel_path, uploaded_file.name


def serve_protected_file(rel_path: str, download_name: str | None = None, as_attachment: bool = True):
    """Safely stream a file from PROTECTED_MEDIA_ROOT preventing path traversal."""
    root = Path(settings.PROTECTED_MEDIA_ROOT).resolve()
    target = (root / rel_path).resolve()
    if not str(target).startswith(str(root)) or not target.is_file():
        raise Http404("الملف غير موجود.")
    filename = download_name or os.path.basename(target)
    return FileResponse(open(target, "rb"), as_attachment=as_attachment, filename=filename)
