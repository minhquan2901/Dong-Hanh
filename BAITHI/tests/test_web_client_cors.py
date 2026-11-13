from fastapi.testclient import TestClient

from web_app import app


def test_vite_origin_can_call_api_with_bearer_token():
    response = TestClient(app).options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed_headers
    assert "content-type" in allowed_headers


def test_health_response_exposes_server_timing_without_query_data():
    response = TestClient(app).get(
        "/health?username=private-user",
        headers={"Origin": "http://localhost:5173"},
    )

    timing = response.headers["server-timing"]
    assert timing.startswith("app;dur=")
    assert timing.removeprefix("app;dur=").replace(".", "", 1).isdigit()
    assert "private-user" not in timing
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "server-timing" in response.headers["access-control-expose-headers"].lower()


def test_unknown_origin_is_not_allowed():
    response = TestClient(app).options(
        "/api/auth/login",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "POST",
        },
    )

    assert "access-control-allow-origin" not in response.headers
