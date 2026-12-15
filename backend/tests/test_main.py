import asyncio

import httpx
import pytest

from backend import main
from backend.main import app


def test_health_endpoint() -> None:
    async def request_health() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get("/api/health")

    response = asyncio.run(request_health())

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.fixture
def gallery_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GALLERY_PASSWORD", "a long shared test password")
    monkeypatch.setenv("CLOUDINARY_URL", "cloudinary://123456:test-secret@test-cloud")
    monkeypatch.setenv("CLOUDINARY_GALLERY_PREFIX", "gallery")
    monkeypatch.setenv("GALLERY_INSECURE_LOCAL_COOKIE", "1")
    main.failures.clear()


def test_gallery_requires_password_and_filters_images(
    gallery_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = []

    def resources(**kwargs: str) -> dict:
        calls.append(kwargs)
        return {"resources": [
            {"public_id": "gallery/protected", "type": "authenticated"},
            {"public_id": "gallery/public", "type": "upload"},
            {"public_id": "other/protected", "type": "authenticated"},
        ]}

    monkeypatch.setattr(main.cloudinary.api, "resources", resources)

    async def run() -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            assert (await client.get("/api/gallery/images")).status_code == 401
            assert (await client.post("/api/gallery/session", json={"password": "wrong"})).status_code == 401
            login = await client.post("/api/gallery/session", json={"password": "a long shared test password"})
            assert login.status_code == 200
            assert "httponly" in login.headers["set-cookie"].lower()
            result = await client.get("/api/gallery/images")
            assert result.json() == {"images": [
                {"id": main.encode_id("gallery/protected"), "delivery_type": "authenticated"},
                {"id": main.encode_id("gallery/public"), "delivery_type": "upload"},
            ]}
            assert [call["type"] for call in calls] == ["authenticated", "upload"]
            assert (await client.get("/api/gallery/images/" + main.encode_id("other/image"))).status_code == 404
            assert (await client.delete("/api/gallery/session")).status_code == 200
            assert (await client.get("/api/gallery/images")).status_code == 401

    asyncio.run(run())


def test_gallery_fails_closed_when_prefix_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CLOUDINARY_GALLERY_PREFIX", raising=False)

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/api/gallery/session", json={"password": "anything"})
            assert response.status_code == 503

    asyncio.run(run())


def test_empty_prefix_lists_only_root_images(
    gallery_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CLOUDINARY_GALLERY_PREFIX", "")
    monkeypatch.setattr(main.cloudinary.api, "resources", lambda **kwargs: {"resources": [
        {"public_id": "root-photo", "type": "upload"},
        {"public_id": "other/photo", "type": "upload"},
    ]})
    monkeypatch.setattr(main.cloudinary.api, "resource", lambda *args, **kwargs: {"type": "upload"})
    real_client = httpx.AsyncClient

    def upstream_client(**kwargs: object) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, content=b"root-image", headers={"content-type": "image/jpeg"})
        ))

    async def run() -> None:
        async with real_client(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post("/api/gallery/session", json={"password": "a long shared test password"})
            assert login.status_code == 200
            result = await client.get("/api/gallery/images")
            assert result.json() == {"images": [{"id": main.encode_id("root-photo"), "delivery_type": "upload"}]}
            nested = "/api/gallery/images/" + main.encode_id("other/photo") + "?delivery_type=upload"
            assert (await client.get(nested)).status_code == 404
            monkeypatch.setattr(main.httpx, "AsyncClient", upstream_client)
            root = "/api/gallery/images/" + main.encode_id("root-photo") + "?delivery_type=upload"
            assert (await client.get(root)).content == b"root-image"

    asyncio.run(run())


def test_image_proxy_never_returns_signed_cloudinary_url(
    gallery_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(main.cloudinary.api, "resource", lambda *args, **kwargs: {"type": "authenticated"})
    requests = []
    real_client = httpx.AsyncClient

    def upstream_client(**kwargs: object) -> httpx.AsyncClient:
        def serve(request: httpx.Request) -> httpx.Response:
            requests.append(str(request.url))
            return httpx.Response(200, content=b"image-data", headers={"content-type": "image/jpeg"})
        return real_client(transport=httpx.MockTransport(serve))

    async def run() -> None:
        async with real_client(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            await client.post("/api/gallery/session", json={"password": "a long shared test password"})
            monkeypatch.setattr(main.httpx, "AsyncClient", upstream_client)
            result = await client.get("/api/gallery/images/" + main.encode_id("gallery/photo"))
            assert result.status_code == 200
            assert result.content == b"image-data"
            assert result.headers["cache-control"] == "private, no-store"
            assert requests[0].startswith("https://res.cloudinary.com/test-cloud/image/authenticated/")
            assert "/s--" in requests[0]
            assert "res.cloudinary.com" not in str(result.headers)

    asyncio.run(run())


def test_public_image_proxy_requires_login_and_uses_upload_delivery(
    gallery_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    resource_calls = []
    upstream_requests = []
    real_client = httpx.AsyncClient

    def resource(public_id: str, **kwargs: str) -> dict:
        resource_calls.append((public_id, kwargs))
        return {"type": "upload"}

    def upstream_client(**kwargs: object) -> httpx.AsyncClient:
        def serve(request: httpx.Request) -> httpx.Response:
            upstream_requests.append(str(request.url))
            return httpx.Response(200, content=b"public-image", headers={"content-type": "image/jpeg"})
        return real_client(transport=httpx.MockTransport(serve))

    monkeypatch.setattr(main.cloudinary.api, "resource", resource)

    async def run() -> None:
        async with real_client(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            path = "/api/gallery/images/" + main.encode_id("gallery/public") + "?delivery_type=upload"
            assert (await client.get(path)).status_code == 401
            await client.post("/api/gallery/session", json={"password": "a long shared test password"})
            monkeypatch.setattr(main.httpx, "AsyncClient", upstream_client)
            response = await client.get(path)
            assert response.status_code == 200
            assert response.content == b"public-image"
            assert resource_calls[0][1]["type"] == "upload"
            assert "/image/upload/" in upstream_requests[0]
            assert (await client.get(path.replace("upload", "private"))).status_code == 422

    asyncio.run(run())
