//! Rust migration bootstrap. Not the runnable alpha backend; implement room API parity before replacing it.
use axum::{routing::get, Json, Router};
use serde_json::{json, Value};
async fn health() -> Json<Value> {
    Json(json!({"ok":true,"version":"0.1.0","runtime":"rust-bootstrap"}))
}
async fn discovery() -> Json<Value> {
    Json(json!({"name":"LOAF","status":"migration-bootstrap","version":"0.1.0","website":"https://loafwith.us","capabilities":["health","discovery"],"note":"Room, agent and MCP parity not implemented in this runtime."}))
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let app = Router::new().route("/health", get(health)).route("/.well-known/loaf.json",get(discovery)).route("/api/v1/discovery",get(discovery));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:8788").await?;
    axum::serve(listener, app).await?;
    Ok(())
}
