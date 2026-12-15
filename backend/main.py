import base64
import hashlib
import hmac
import os
import time
from pathlib import Path
from threading import Lock
from typing import Literal
from urllib.parse import unquote, urlsplit

import cloudinary
import cloudinary.api
import httpx
from dotenv import load_dotenv
from fastapi import Cookie, FastAPI, HTTPException, Response
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).with_name(".env"))

app = FastAPI(title="Kämppän API")

SESSION_AGE = 8 * 60 * 60
COOKIE_NAME = "kamppan_gallery"
DeliveryType = Literal["authenticated", "upload"]
DELIVERY_TYPES: tuple[DeliveryType, ...] = ("authenticated", "upload")
failures: list[float] = []
failure_lock = Lock()


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def settings() -> tuple[str, str, str]:
    password = os.getenv("GALLERY_PASSWORD", "")
    cloudinary_url = os.getenv("CLOUDINARY_URL", "")
    prefix = os.getenv("CLOUDINARY_GALLERY_PREFIX")
    if not password or not cloudinary_url or prefix is None:
        raise HTTPException(503, "Gallery is not configured.")
    if prefix and not prefix.strip("/"):
        raise HTTPException(503, "Gallery is not configured.")
    prefix = prefix.strip("/")
    parsed = urlsplit(cloudinary_url)
    if parsed.scheme != "cloudinary" or not parsed.hostname or not parsed.username or not parsed.password:
        raise HTTPException(503, "Gallery is not configured.")
    return password, cloudinary_url, prefix + "/" if prefix else ""


def serializer(password: str, cloudinary_url: str) -> URLSafeTimedSerializer:
    key = hashlib.sha256(f"{password}\0{cloudinary_url}".encode()).hexdigest()
    return URLSafeTimedSerializer(key, salt="gallery-session")


def require_session(cookie: str | None) -> tuple[str, str, str]:
    password, cloudinary_url, prefix = settings()
    try:
        if not cookie or serializer(password, cloudinary_url).loads(cookie, max_age=SESSION_AGE) != "gallery":
            raise HTTPException(401, "Please unlock the gallery.")
    except (BadSignature, SignatureExpired):
        raise HTTPException(401, "Please unlock the gallery.") from None
    return password, cloudinary_url, prefix


class Login(BaseModel):
    password: str = Field(max_length=1024)


@app.post("/api/gallery/session")
def login(body: Login, response: Response) -> dict[str, str]:
    password, cloudinary_url, _ = settings()
    now = time.monotonic()
    with failure_lock:
        failures[:] = [failed for failed in failures if now - failed < 60]
        if len(failures) >= 5:
            raise HTTPException(429, "Too many attempts. Try again in a minute.")
        if not hmac.compare_digest(body.password.encode(), password.encode()):
            failures.append(now)
            raise HTTPException(401, "Incorrect password.")
        failures.clear()
    response.set_cookie(
        COOKIE_NAME,
        serializer(password, cloudinary_url).dumps("gallery"),
        max_age=SESSION_AGE,
        httponly=True,
        secure=os.getenv("GALLERY_INSECURE_LOCAL_COOKIE") != "1",
        samesite="strict",
        path="/api/gallery",
    )
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


@app.delete("/api/gallery/session")
def logout(response: Response) -> dict[str, str]:
    response.delete_cookie(COOKIE_NAME, path="/api/gallery", samesite="strict")
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


def configure_cloudinary(cloudinary_url: str) -> None:
    parsed = urlsplit(cloudinary_url)
    cloudinary.config(
        cloud_name=parsed.hostname,
        api_key=unquote(parsed.username or ""),
        api_secret=unquote(parsed.password or ""),
        secure=True,
    )


def encode_id(public_id: str) -> str:
    return base64.urlsafe_b64encode(public_id.encode()).decode().rstrip("=")


def decode_id(image_id: str) -> str:
    try:
        return base64.b64decode(image_id + "=" * (-len(image_id) % 4), altchars=b"-_", validate=True).decode()
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(404, "Image not found.") from None


def matches_prefix(public_id: str, prefix: str) -> bool:
    return public_id.startswith(prefix) if prefix else bool(public_id) and "/" not in public_id


@app.get("/api/gallery/images")
def list_images(response: Response, kamppan_gallery: str | None = Cookie(default=None)) -> dict[str, list[dict[str, str]]]:
    _, cloudinary_url, prefix = require_session(kamppan_gallery)
    configure_cloudinary(cloudinary_url)
    images = []
    for delivery_type in DELIVERY_TYPES:
        cursor = None
        while True:
            options = {"type": delivery_type, "max_results": 100}
            if prefix:
                options["prefix"] = prefix
            if cursor:
                options["next_cursor"] = cursor
            result = cloudinary.api.resources(**options)
            images.extend(
                {"id": encode_id(image["public_id"]), "delivery_type": delivery_type}
                for image in result["resources"]
                if matches_prefix(image["public_id"], prefix) and image.get("type") == delivery_type
            )
            cursor = result.get("next_cursor")
            if not cursor:
                break
    response.headers["Cache-Control"] = "no-store"
    return {"images": images}


@app.get("/api/gallery/images/{image_id}")
async def image(
    image_id: str,
    delivery_type: DeliveryType = "authenticated",
    kamppan_gallery: str | None = Cookie(default=None),
) -> Response:
    _, cloudinary_url, prefix = require_session(kamppan_gallery)
    public_id = decode_id(image_id)
    if not matches_prefix(public_id, prefix):
        raise HTTPException(404, "Image not found.")
    configure_cloudinary(cloudinary_url)
    try:
        resource = cloudinary.api.resource(public_id, type=delivery_type, resource_type="image")
    except cloudinary.api.NotFound:
        raise HTTPException(404, "Image not found.") from None
    if resource.get("type") != delivery_type:
        raise HTTPException(404, "Image not found.")
    url, _ = cloudinary.utils.cloudinary_url(public_id, type=delivery_type, resource_type="image", sign_url=True, secure=True)
    try:
        async with httpx.AsyncClient(follow_redirects=False, timeout=30) as client:
            upstream = await client.get(url)
            upstream.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(502, "Cloudinary image could not be retrieved.") from None
    content_type = upstream.headers.get("content-type", "")
    if not content_type.startswith("image/") or content_type == "image/svg+xml":
        raise HTTPException(502, "Unsupported image returned by Cloudinary.")
    return Response(upstream.content, media_type=content_type, headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
