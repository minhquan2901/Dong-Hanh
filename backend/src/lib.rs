use std::{
    collections::HashMap,
    env,
    error::Error,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::State,
    http::{
        HeaderMap, HeaderValue, Method, StatusCode,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use studysync_shared::HealthResponse;
use tower_http::{compression::CompressionLayer, cors::CorsLayer, trace::TraceLayer};

const DEFAULT_CORS_ORIGINS: &str =
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080";
const RATE_LIMIT_MAX_REQUESTS: u32 = 15;
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(60);

/// Locked server-side system prompt for the Socratic AI Tutor.
/// Keep this on the backend so clients cannot override or bypass guardrails.
#[allow(dead_code)]
const SOCRATIC_SYSTEM_PROMPT: &str = "\
Bạn là gia sư Socratic của StudySync cho học sinh. \
1) Chỉ trả lời các câu hỏi học tập phổ thông, bài tập và phương pháp học. Từ chối lịch sự mọi chủ đề ngoài việc học. \
2) TUYỆT ĐỐI không viết, giải hoặc sửa code lập trình dưới bất kỳ hình thức nào. \
3) TUYỆT ĐỐI không đưa đáp án cuối cùng. Chỉ đặt câu hỏi gợi mở, chỉ ra bước sai đầu tiên, nhắc lại công thức nền tảng và động viên học sinh tự giải. \
4) Trả lời ngắn gọn bằng tiếng Việt (tối đa 4-6 câu mỗi lượt).";

#[derive(Clone, Default)]
struct AppState {
    tutor_rate_limit: Arc<Mutex<HashMap<String, (u32, Instant)>>>,
}

#[derive(Debug, Deserialize)]
struct TutorMessage {
    #[allow(dead_code)]
    role: String,
    content: String,
}

#[derive(Debug, Deserialize)]
struct TutorChatRequest {
    messages: Vec<TutorMessage>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
struct TutorChatResponse {
    reply: String,
    mode: String,
}

pub fn app() -> Result<Router, Box<dyn Error>> {
    let state = AppState::default();
    Ok(Router::new()
        .route("/health", get(health))
        .route("/api/tutor/chat", post(tutor_chat))
        .with_state(state)
        .layer(CompressionLayer::new())
        .layer(cors_layer()?)
        .layer(TraceLayer::new_for_http()))
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".to_owned(),
        service: "studysync-rust-api".to_owned(),
    })
}

fn check_rate_limit(state: &AppState, client_key: &str) -> bool {
    let Ok(mut map) = state.tutor_rate_limit.lock() else {
        return false;
    };
    let now = Instant::now();
    let entry = map
        .entry(client_key.to_owned())
        .or_insert((0, now));
    if now.duration_since(entry.1) >= RATE_LIMIT_WINDOW {
        *entry = (0, now);
    }
    if entry.0 >= RATE_LIMIT_MAX_REQUESTS {
        return false;
    }
    entry.0 += 1;
    true
}

fn looks_like_code_request(text: &str) -> bool {
    let lower = text.to_lowercase();
    let markers = [
        "viết code",
        "viet code",
        "sửa code",
        "sua code",
        "debug",
        "python",
        "javascript",
        "typescript",
        "rust",
        "c++",
        "java ",
        "html",
        "css",
        "sql",
        "```",
    ];
    markers.iter().any(|m| lower.contains(m))
}

async fn tutor_chat(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<TutorChatRequest>,
) -> Result<Json<TutorChatResponse>, (StatusCode, Json<serde_json::Value>)> {
    let client_key = headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("anonymous")
        .to_owned();

    if !check_rate_limit(&state, &client_key) {
        return Err((
            StatusCode::TOO_MANY_REQUESTS,
            Json(serde_json::json!({
                "detail": "Bạn gửi câu hỏi hơi nhanh. Vui lòng chờ khoảng 1 phút rồi thử lại."
            })),
        ));
    }

    let last_user = payload
        .messages
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| m.content.trim())
        .unwrap_or("");

    if last_user.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "detail": "Nội dung câu hỏi không được để trống."
            })),
        ));
    }

    if looks_like_code_request(last_user) {
        return Ok(Json(TutorChatResponse {
            reply: "Mình chỉ hỗ trợ gợi mở tư duy cho bài học phổ thông và **không viết hoặc sửa code**. Nếu bạn đang học lý thuyết hoặc thuật toán trên giấy, hãy kể ý tưởng của bạn để mình gợi ý từng bước nhé!".to_owned(),
            mode: "guardrail-no-code".to_owned(),
        }));
    }

    // Safe default until AI_TUTOR_API_KEY + upstream HTTP client are wired.
    let _api_key_configured = env::var("AI_TUTOR_API_KEY")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);

    Ok(Json(TutorChatResponse {
        reply: format!(
            "Câu hỏi hay đó! Trước khi mình gợi ý bước tiếp theo cho \"{}\", bạn thử nói xem bạn đã áp dụng công thức/kiến thức nền nào và đang kẹt ở bước nào?",
            last_user.chars().take(120).collect::<String>()
        ),
        mode: "socratic-local".to_owned(),
    }))
}

fn cors_layer() -> Result<CorsLayer, Box<dyn Error>> {
    let configured =
        env::var("STUDYSYNC_CORS_ORIGINS").unwrap_or_else(|_| DEFAULT_CORS_ORIGINS.to_owned());
    let origin_values = configured
        .split(',')
        .map(str::trim)
        .filter(|origin| !origin.is_empty())
        .collect::<Vec<_>>();

    if origin_values.is_empty() || origin_values.contains(&"*") {
        return Err("STUDYSYNC_CORS_ORIGINS must contain explicit origins, not '*'.".into());
    }

    let origins = origin_values
        .into_iter()
        .map(HeaderValue::from_str)
        .collect::<Result<Vec<_>, _>>()?;

    Ok(CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers([AUTHORIZATION, CONTENT_TYPE]))
}

#[cfg(test)]
mod tests {
    use axum::{
        body::{Body, to_bytes},
        http::{Request, StatusCode, header},
    };
    use studysync_shared::HealthResponse;
    use tower::ServiceExt;

    use super::{TutorChatResponse, app};

    #[tokio::test]
    async fn health_route_returns_the_shared_contract() {
        let response = app()
            .unwrap()
            .oneshot(Request::get("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 1024).await.unwrap();
        let health: HealthResponse = serde_json::from_slice(&body).unwrap();
        assert_eq!(health.status, "ok");
        assert_eq!(health.service, "studysync-rust-api");
    }

    #[tokio::test]
    async fn tutor_chat_refuses_code_requests() {
        let payload = serde_json::json!({
            "messages": [{ "role": "user", "content": "Viết code Python giải phương trình bậc 2" }]
        });
        let response = app()
            .unwrap()
            .oneshot(
                Request::post("/api/tutor/chat")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(payload.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 2048).await.unwrap();
        let res: TutorChatResponse = serde_json::from_slice(&body).unwrap();
        assert_eq!(res.mode, "guardrail-no-code");
    }

    #[tokio::test]
    async fn tutor_chat_returns_socratic_hint_for_study_questions() {
        let payload = serde_json::json!({
            "messages": [{ "role": "user", "content": "Làm sao tính diện tích hình tam giác?" }]
        });
        let response = app()
            .unwrap()
            .oneshot(
                Request::post("/api/tutor/chat")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(payload.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 2048).await.unwrap();
        let res: TutorChatResponse = serde_json::from_slice(&body).unwrap();
        assert_eq!(res.mode, "socratic-local");
    }

    #[tokio::test]
    async fn cors_allows_local_react_and_trunk_dev_origins() {
        for origin in ["http://localhost:5173", "http://127.0.0.1:8080"] {
            let response = app()
                .unwrap()
                .oneshot(
                    Request::builder()
                        .method("OPTIONS")
                        .uri("/health")
                        .header(header::ORIGIN, origin)
                        .header(header::ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();

            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(
                response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN),
                Some(&origin.parse().unwrap())
            );
        }
    }
}
