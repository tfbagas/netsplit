use serde::Serialize;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::net::UdpSocket;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use tauri::{AppHandle, Emitter, State};
use tiny_http::{Header, Method, Response, Server, StatusCode};

struct SharedSyncData {
    pin: String,
    payload: Value,
}

struct RunningServer {
    _port: u16,
    stop_flag: Arc<AtomicBool>,
    server: Arc<Server>,
    join_handle: Option<JoinHandle<()>>,
}

pub struct LanSyncManager {
    shared: Arc<Mutex<SharedSyncData>>,
    running: Mutex<Option<RunningServer>>,
}

impl Default for LanSyncManager {
    fn default() -> Self {
        Self {
            shared: Arc::new(Mutex::new(SharedSyncData {
                pin: String::new(),
                payload: json!({
                    "appName": "NetSplit",
                    "schemaVersion": 1,
                    "deviceId": "host",
                    "deviceName": "Laptop Windows",
                    "exportedAt": 0,
                    "data": {
                        "members": [],
                        "billingPeriods": [],
                        "payments": [],
                        "cashLedger": [],
                        "settings": {
                            "id": "default",
                            "adminName": "",
                            "paymentInfo": "",
                            "defaultDueDay": 20,
                            "dueReminderEnabled": true,
                            "waTemplate": "",
                            "updatedAt": 0
                        }
                    }
                }),
            })),
            running: Mutex::new(None),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanServerStatus {
    pub running: bool,
    pub ip: String,
    pub port: u16,
    pub pin: String,
}

fn detect_local_ipv4() -> String {
    if let Ok(ip) = local_ip_address::local_ip() {
        if ip.is_ipv4() && !ip.is_loopback() {
            return ip.to_string();
        }
    }

    // Offline UDP routing table probe fallback (does not transmit network packets)
    if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("192.168.1.1:80").is_ok() || socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                let ip = addr.ip();
                if ip.is_ipv4() && !ip.is_loopback() {
                    return ip.to_string();
                }
            }
        }
    }

    "127.0.0.1".to_string()
}

fn cors_headers() -> Vec<Header> {
    vec![
        Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        Header::from_bytes(
            &b"Access-Control-Allow-Headers"[..],
            &b"Content-Type, X-Sync-Pin, X-Sync-Mode"[..],
        )
        .unwrap(),
        Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..])
            .unwrap(),
    ]
}

fn json_response(status: u16, body: &Value) -> Response<std::io::Cursor<Vec<u8>>> {
    let bytes = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
    let mut response = Response::from_data(bytes).with_status_code(StatusCode(status));
    if let Ok(ct) = Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..])
    {
        response = response.with_header(ct);
    }
    for header in cors_headers() {
        response = response.with_header(header);
    }
    response
}

fn record_timestamp(item: &Value) -> i64 {
    item.get("updatedAt")
        .and_then(|v| v.as_i64())
        .or_else(|| item.get("createdAt").and_then(|v| v.as_i64()))
        .unwrap_or(0)
}

fn merge_table_arrays(local: &[Value], incoming: &[Value]) -> (Vec<Value>, Value) {
    let mut map: HashMap<String, Value> = HashMap::new();
    for item in local {
        if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
            map.insert(id.to_string(), item.clone());
        }
    }

    let mut added: usize = 0;
    let mut updated: usize = 0;
    let mut unchanged: usize = 0;

    for item in incoming {
        let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        match map.get(id) {
            None => {
                map.insert(id.to_string(), item.clone());
                added += 1;
            }
            Some(existing) => {
                if record_timestamp(item) > record_timestamp(existing) {
                    map.insert(id.to_string(), item.clone());
                    updated += 1;
                } else {
                    unchanged += 1;
                }
            }
        }
    }

    let merged: Vec<Value> = map.into_values().collect();
    let counts = json!({
        "addedCount": added,
        "updatedCount": updated,
        "unchangedCount": unchanged
    });
    (merged, counts)
}

fn merge_sync_payloads(local: &Value, incoming: &Value, overwrite_host: bool) -> (Value, Value) {
    if overwrite_host {
        let empty = vec![];
        let members = incoming
            .pointer("/data/members")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty);
        let periods = incoming
            .pointer("/data/billingPeriods")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty);
        let payments = incoming
            .pointer("/data/payments")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty);
        let ledger = incoming
            .pointer("/data/cashLedger")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty);

        let mut next = incoming.clone();
        if let Some(obj) = next.as_object_mut() {
            if let Some(dev_id) = local.get("deviceId").cloned() {
                obj.insert("deviceId".to_string(), dev_id);
            }
            if let Some(dev_name) = local.get("deviceName").cloned() {
                obj.insert("deviceName".to_string(), dev_name);
            }
        }

        let summary = json!({
            "members": { "addedCount": members.len(), "updatedCount": 0, "unchangedCount": 0 },
            "billingPeriods": { "addedCount": periods.len(), "updatedCount": 0, "unchangedCount": 0 },
            "payments": { "addedCount": payments.len(), "updatedCount": 0, "unchangedCount": 0 },
            "cashLedger": { "addedCount": ledger.len(), "updatedCount": 0, "unchangedCount": 0 },
            "settings": { "addedCount": 0, "updatedCount": 1, "unchangedCount": 0 },
            "totalAdded": members.len() + periods.len() + payments.len() + ledger.len(),
            "totalUpdated": 1,
            "totalUnchanged": 0
        });
        return (next, summary);
    }

    let empty = vec![];
    let (members, m_counts) = merge_table_arrays(
        local
            .pointer("/data/members")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
        incoming
            .pointer("/data/members")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
    );
    let (periods, p_counts) = merge_table_arrays(
        local
            .pointer("/data/billingPeriods")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
        incoming
            .pointer("/data/billingPeriods")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
    );
    let (payments, pay_counts) = merge_table_arrays(
        local
            .pointer("/data/payments")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
        incoming
            .pointer("/data/payments")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
    );
    let (ledger, l_counts) = merge_table_arrays(
        local
            .pointer("/data/cashLedger")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
        incoming
            .pointer("/data/cashLedger")
            .and_then(|v| v.as_array())
            .unwrap_or(&empty),
    );

    let local_settings = local
        .pointer("/data/settings")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let incoming_settings = incoming
        .pointer("/data/settings")
        .cloned()
        .unwrap_or_else(|| json!({}));

    let incoming_settings_newer =
        record_timestamp(&incoming_settings) > record_timestamp(&local_settings);
    let merged_settings = if incoming_settings_newer {
        incoming_settings
    } else {
        local_settings
    };

    let s_counts = json!({
        "addedCount": 0,
        "updatedCount": if incoming_settings_newer { 1 } else { 0 },
        "unchangedCount": if incoming_settings_newer { 0 } else { 1 }
    });

    let mut data_obj = Map::new();
    data_obj.insert("members".to_string(), Value::Array(members));
    data_obj.insert("billingPeriods".to_string(), Value::Array(periods));
    data_obj.insert("payments".to_string(), Value::Array(payments));
    data_obj.insert("cashLedger".to_string(), Value::Array(ledger));
    data_obj.insert("settings".to_string(), merged_settings);

    let merged_payload = json!({
        "appName": "NetSplit",
        "schemaVersion": 1,
        "deviceId": local.get("deviceId").cloned().unwrap_or_else(|| json!("host")),
        "deviceName": local.get("deviceName").cloned().unwrap_or_else(|| json!("Laptop Windows")),
        "exportedAt": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0),
        "data": Value::Object(data_obj)
    });

    let sum_field = |field: &str| -> u64 {
        [&m_counts, &p_counts, &pay_counts, &l_counts, &s_counts]
            .iter()
            .map(|c| c.get(field).and_then(|v| v.as_u64()).unwrap_or(0))
            .sum()
    };

    let summary = json!({
        "members": m_counts,
        "billingPeriods": p_counts,
        "payments": pay_counts,
        "cashLedger": l_counts,
        "settings": s_counts,
        "totalAdded": sum_field("addedCount"),
        "totalUpdated": sum_field("updatedCount"),
        "totalUnchanged": sum_field("unchangedCount")
    });

    (merged_payload, summary)
}

#[tauri::command]
pub fn get_local_ip() -> String {
    detect_local_ipv4()
}

#[tauri::command]
pub fn update_lan_sync_snapshot(
    state: State<'_, LanSyncManager>,
    payload_json: String,
) -> Result<(), String> {
    let parsed: Value =
        serde_json::from_str(&payload_json).map_err(|e| format!("Invalid payload JSON: {e}"))?;
    let mut guard = state
        .shared
        .lock()
        .map_err(|_| "Gagal mengunci state sinkronisasi.".to_string())?;
    guard.payload = parsed;
    Ok(())
}

#[tauri::command]
pub fn start_lan_sync_server(
    app: AppHandle,
    state: State<'_, LanSyncManager>,
    port: u16,
    pin: String,
    initial_payload_json: String,
) -> Result<LanServerStatus, String> {
    let parsed_payload: Value = serde_json::from_str(&initial_payload_json)
        .map_err(|e| format!("Payload awal tidak valid: {e}"))?;

    // Stop any previously running server first
    stop_internal(&state)?;

    {
        let mut shared_guard = state
            .shared
            .lock()
            .map_err(|_| "Gagal mengunci data sync.".to_string())?;
        shared_guard.pin = pin.trim().to_string();
        shared_guard.payload = parsed_payload;
    }

    let bind_addr = format!("0.0.0.0:{port}");
    let server = Arc::new(
        Server::http(&bind_addr)
            .map_err(|e| format!("Gagal membuka server HTTP lokal di {bind_addr}: {e}"))?,
    );

    let stop_flag = Arc::new(AtomicBool::new(false));
    let server_clone = Arc::clone(&server);
    let stop_clone = Arc::clone(&stop_flag);
    let shared_clone = Arc::clone(&state.shared);

    let join_handle = thread::spawn(move || {
        while !stop_clone.load(Ordering::Relaxed) {
            let mut request = match server_clone.recv() {
                Ok(req) => req,
                Err(_) => break,
            };

            if stop_clone.load(Ordering::Relaxed) {
                break;
            }

            // Handle CORS preflight without requiring PIN
            if request.method() == &Method::Options {
                let mut res = Response::empty(StatusCode(204));
                for h in cors_headers() {
                    res = res.with_header(h);
                }
                let _ = request.respond(res);
                continue;
            }

            let provided_pin = request
                .headers()
                .iter()
                .find(|h| h.field.equiv("X-Sync-Pin"))
                .map(|h| h.value.as_str().trim().to_string())
                .unwrap_or_default();

            let expected_pin = shared_clone
                .lock()
                .map(|g| g.pin.clone())
                .unwrap_or_default();

            if expected_pin.is_empty() || provided_pin != expected_pin {
                let _ = request.respond(json_response(
                    401,
                    &json!({ "ok": false, "error": "PIN sinkronisasi tidak valid." }),
                ));
                continue;
            }

            let path = request.url().split('?').next().unwrap_or("/");

            match (request.method(), path) {
                (&Method::Get, "/ping") => {
                    let body = shared_clone
                        .lock()
                        .map(|g| {
                            let p = &g.payload;
                            json!({
                                "ok": true,
                                "appName": "NetSplit",
                                "deviceName": p.get("deviceName").cloned().unwrap_or_else(|| json!("Laptop Windows")),
                                "deviceId": p.get("deviceId").cloned().unwrap_or_else(|| json!("host")),
                                "exportedAt": p.get("exportedAt").cloned().unwrap_or_else(|| json!(0)),
                                "counts": {
                                    "members": p.pointer("/data/members").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                                    "billingPeriods": p.pointer("/data/billingPeriods").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                                    "payments": p.pointer("/data/payments").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                                    "cashLedger": p.pointer("/data/cashLedger").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0)
                                }
                            })
                        })
                        .unwrap_or_else(|_| json!({ "ok": false }));
                    let _ = request.respond(json_response(200, &body));
                }
                (&Method::Get, "/sync-data") => {
                    let body = shared_clone
                        .lock()
                        .map(|g| g.payload.clone())
                        .unwrap_or_else(|_| json!({}));
                    let _ = request.respond(json_response(200, &body));
                }
                (&Method::Post, "/sync-merge") => {
                    let sync_mode = request
                        .headers()
                        .iter()
                        .find(|h| h.field.equiv("X-Sync-Mode"))
                        .map(|h| h.value.as_str().trim().to_lowercase())
                        .unwrap_or_else(|| "merge".to_string());
                    let overwrite_host = sync_mode == "overwrite_host";

                    let mut body_str = String::new();
                    if request.as_reader().read_to_string(&mut body_str).is_err() {
                        let _ = request.respond(json_response(
                            400,
                            &json!({ "ok": false, "error": "Gagal membaca body permintaan." }),
                        ));
                        continue;
                    }

                    let incoming: Value = match serde_json::from_str(&body_str) {
                        Ok(v) => v,
                        Err(_) => {
                            let _ = request.respond(json_response(
                                400,
                                &json!({ "ok": false, "error": "Payload JSON tidak valid." }),
                            ));
                            continue;
                        }
                    };

                    let merge_result = shared_clone.lock().map(|mut guard| {
                        let (merged, summary) =
                            merge_sync_payloads(&guard.payload, &incoming, overwrite_host);
                        guard.payload = merged.clone();
                        (merged, summary)
                    });

                    match merge_result {
                        Ok((merged_payload, summary)) => {
                            let _ = app.emit("lan-sync-received", &merged_payload);
                            let _ = request.respond(json_response(
                                200,
                                &json!({
                                    "ok": true,
                                    "mergedPayload": merged_payload,
                                    "summary": summary
                                }),
                            ));
                        }
                        Err(_) => {
                            let _ = request.respond(json_response(
                                500,
                                &json!({ "ok": false, "error": "Gagal menggabungkan data di Host." }),
                            ));
                        }
                    }
                }
                _ => {
                    let _ = request.respond(json_response(
                        404,
                        &json!({ "ok": false, "error": "Endpoint LAN Sync tidak ditemukan." }),
                    ));
                }
            }
        }
    });

    let mut running_guard = state
        .running
        .lock()
        .map_err(|_| "Gagal menyimpan status server.".to_string())?;
    *running_guard = Some(RunningServer {
        _port: port,
        stop_flag,
        server,
        join_handle: Some(join_handle),
    });

    Ok(LanServerStatus {
        running: true,
        ip: detect_local_ipv4(),
        port,
        pin: pin.trim().to_string(),
    })
}

fn stop_internal(state: &State<'_, LanSyncManager>) -> Result<(), String> {
    let mut running_guard = state
        .running
        .lock()
        .map_err(|_| "Gagal mengunci status server.".to_string())?;
    if let Some(mut handle) = running_guard.take() {
        handle.stop_flag.store(true, Ordering::Relaxed);
        handle.server.unblock();
        if let Some(jh) = handle.join_handle.take() {
            let _ = jh.join();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn stop_lan_sync_server(state: State<'_, LanSyncManager>) -> Result<LanServerStatus, String> {
    stop_internal(&state)?;
    Ok(LanServerStatus {
        running: false,
        ip: detect_local_ipv4(),
        port: 8765,
        pin: String::new(),
    })
}
