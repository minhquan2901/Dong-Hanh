use std::{env, error::Error};

use axum::{
    Json, Router,
    http::{
        HeaderValue, Method,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
    routing::get,
};
use studysync_shared::HealthResponse;
use tower_http::{compression::CompressionLayer, cors::CorsLayer, trace::TraceLayer};

const DEFAULT_CORS_ORIGINS: &str =
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080";

pub fn app() -> Result<Router, Box<dyn Error>> {
    Ok(Router::new()
        .route("/health", get(health))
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
        .allow_methods([Method::GET, Method::OPTIONS])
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

    use super::app;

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
                Some(&header::HeaderValue::from_str(origin).unwrap())
            );
        }
    }
}
