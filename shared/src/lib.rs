use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HealthResponse {
    pub status: String,
    pub service: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ApiError {
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pin: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{ApiError, HealthResponse, LoginRequest};

    #[test]
    fn health_response_uses_the_existing_json_field_names() {
        let response = HealthResponse {
            status: "ok".to_owned(),
            service: "studysync-rust-api".to_owned(),
        };

        assert_eq!(
            serde_json::to_string(&response).unwrap(),
            r#"{"status":"ok","service":"studysync-rust-api"}"#
        );
    }

    #[test]
    fn login_pin_is_optional_for_existing_clients() {
        let request: LoginRequest =
            serde_json::from_str(r#"{"username":"student1","password":"secret"}"#).unwrap();

        assert_eq!(request.pin, None);
        assert_eq!(
            serde_json::to_string(&request).unwrap(),
            r#"{"username":"student1","password":"secret"}"#
        );
    }

    #[test]
    fn api_error_matches_fastapi_detail_shape() {
        let error = ApiError {
            detail: "Invalid credentials".to_owned(),
        };

        assert_eq!(
            serde_json::to_string(&error).unwrap(),
            r#"{"detail":"Invalid credentials"}"#
        );
    }
}
