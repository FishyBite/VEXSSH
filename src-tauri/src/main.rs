#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    #[cfg(windows)]
    {
        extern "C" {
            fn vex_rdp_worker_main_if_requested() -> std::os::raw::c_int;
        }
        // Workers run their own native message loop and never initialize Tauri or the vault.
        let exit = unsafe { vex_rdp_worker_main_if_requested() };
        if exit >= 0 {
            std::process::exit(exit);
        }
    }
    if vexssh_lib::run_update_helper_if_requested() {
        return;
    }
    vexssh_lib::run();
}
