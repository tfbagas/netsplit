mod lan_sync;

use lan_sync::{
    get_local_ip, start_lan_sync_server, stop_lan_sync_server, update_lan_sync_snapshot,
    LanSyncManager,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(LanSyncManager::default())
        .invoke_handler(tauri::generate_handler![
            get_local_ip,
            start_lan_sync_server,
            stop_lan_sync_server,
            update_lan_sync_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("error while running NetSplit Tauri application");
}
