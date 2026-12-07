fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR"));
        let library = std::path::PathBuf::from(std::env::var_os("SystemRoot").expect("SystemRoot"))
            .join("System32/mstscax.dll");
        let library = library.to_string_lossy().replace('\\', "/");
        std::fs::write(
            out.join("rdp_type_library.h"),
            format!("#import \"{library}\" raw_interfaces_only named_guids\n"),
        )
        .expect("Write RDP type library import");
        println!("cargo:rerun-if-changed=src/rdp_host.cpp");
        println!("cargo:rerun-if-changed=src/rdp_worker.cpp");
        println!("cargo:rerun-if-changed=src/rdp_surface.cpp");
        cc::Build::new()
            .cpp(true)
            .include(&out)
            .flag("/std:c++17")
            .flag("/EHsc")
            .files([
                "src/rdp_host.cpp",
                "src/rdp_worker.cpp",
                "src/rdp_surface.cpp",
            ])
            .compile("vexssh_rdp_host");
        println!("cargo:rustc-link-lib=shell32");
        println!("cargo:rustc-link-lib=ole32");
        println!("cargo:rustc-link-lib=oleaut32");
        println!("cargo:rustc-link-lib=user32");
        println!("cargo:rustc-link-lib=gdi32");
        println!("cargo:rustc-link-lib=uuid");
    }
    let dir = std::path::PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR"))
        .join("dbbridge.exe");
    let source = "../tools/dbbridge";
    println!("cargo:rerun-if-changed={source}");
    let status = std::process::Command::new("go")
        .current_dir(source)
        .env("CGO_ENABLED", "0")
        .args([
            "build",
            "-mod=readonly",
            "-buildvcs=false",
            "-trimpath",
            "-ldflags=-s -w",
            "-o",
        ])
        .arg(dir)
        .arg(".")
        .status()
        .expect("Install Go to build the embedded VEXSSH database drivers");
    assert!(status.success(), "Failed to build the database drivers");
    let manifest = tauri_build::AppManifest::new().commands(&["request"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Could not prepare the VEXSSH desktop application");
}
