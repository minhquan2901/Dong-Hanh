#[cfg(target_arch = "wasm32")]
use leptos::mount::mount_to_body;
use leptos::prelude::*;
#[cfg(target_arch = "wasm32")]
use studysync_shared::HealthResponse;

#[component]
fn App() -> impl IntoView {
    let (api_status, set_api_status) = signal("Đang kết nối API Rust...".to_owned());

    #[cfg(not(target_arch = "wasm32"))]
    let _ = set_api_status;

    #[cfg(target_arch = "wasm32")]
    Effect::new(move |_| {
        let api_base = option_env!("VITE_API_BASE_URL")
            .filter(|value| !value.is_empty())
            .unwrap_or("http://127.0.0.1:8000")
            .to_owned();

        wasm_bindgen_futures::spawn_local(async move {
            let status = match gloo_net::http::Request::get(&format!("{api_base}/health"))
                .send()
                .await
            {
                Ok(response) if response.ok() => match response.json::<HealthResponse>().await {
                    Ok(health) => format!("API {} ({})", health.status, health.service),
                    Err(_) => "API trả về dữ liệu không đúng định dạng".to_owned(),
                },
                Ok(response) => format!("API trả về HTTP {}", response.status()),
                Err(_) => "Chưa kết nối được API; kiểm tra backend và CORS".to_owned(),
            };

            set_api_status.set(status);
        });
    });

    view! {
        <main>
            <h1>"StudySync"</h1>
            <p>"Rust workspace đang được khởi tạo."</p>
            <output aria-live="polite">{move || api_status.get()}</output>
        </main>
    }
}

fn main() {
    mount_to_body(App);
}
