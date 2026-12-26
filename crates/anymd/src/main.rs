mod login;
mod pro_hint;

use anymd::{
    cli, discover_compat, http_transport, pro, setup, source_access::SourceAccessPolicy,
    PdfReaderMcp, SERVER_VERSION,
};
use rmcp::transport::async_rw::AsyncRwTransport;
use rmcp::{ServerHandler, ServiceExt};

fn main() -> anyhow::Result<()> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    if arguments.first().map(String::as_str) == Some("__cite-check-worker") {
        return anymd::cite_check::worker(&arguments[1..]).map_err(anyhow::Error::msg);
    }
    if arguments.first().map(String::as_str) == Some("__ocr-vlm-worker") {
        return anymd::ocr_vlm::worker(&arguments[1..]).map_err(anyhow::Error::msg);
    }
    if arguments.first().map(String::as_str) == Some("__video-worker") {
        return anymd::video_request::worker(&arguments[1..]).map_err(anyhow::Error::msg);
    }
    match cli::mode(&arguments) {
        cli::Mode::Login(arguments) => login::run(&arguments),
        cli::Mode::Doctor => {
            doctor();
            Ok(())
        }
        cli::Mode::Version => {
            println!("anymd {SERVER_VERSION}");
            Ok(())
        }
        cli::Mode::Setup(arguments) => std::process::exit(setup::run(&arguments)),
        cli::Mode::Pro(arguments) => std::process::exit(pro::run(&arguments)),
        cli::Mode::Cli(arguments) => {
            if arguments.first().is_some_and(|arg| arg == "lookup") {
                let policy = SourceAccessPolicy::from_process().map_err(|_| {
                    anyhow::anyhow!("Invalid filesystem policy; check --allow-dir.")
                })?;
                std::process::exit(cli::run(arguments, &policy));
            }
            let policy = SourceAccessPolicy::from_process().map_err(anyhow::Error::msg)?;
            anymd_formats::cache::prune_images_daily();
            let informational = arguments
                .iter()
                .take_while(|a| a.as_str() != "--")
                .any(|a| matches!(a.as_str(), "-h" | "--help" | "-V" | "--version"));
            let code = cli::run_with_evidence(arguments, &policy, pro_hint::after_success);
            if code == 0 && !informational {
                if let Some(root) = anymd_formats::cache::cache_dir() {
                    mcp_kit::star_hint::after_success(
                        "Enjoying anymd? A GitHub star helps others find it: https://github.com/SylphxAI/anymd",
                        "ANYMD_NO_STAR_HINT",
                        &root,
                        false,
                    );
                }
            }
            std::process::exit(code);
        }
        cli::Mode::Mcp => tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()?
            .block_on(serve()),
    }
}

fn doctor() {
    let tool = |name: &str| {
        std::env::var_os("PATH")
            .map(|path| std::env::split_paths(&path).any(|dir| dir.join(name).is_file()))
            .unwrap_or(false)
    };
    println!("anymd {SERVER_VERSION} (native Rust)");
    for (name, purpose) in [
        ("tesseract", "OCR for images and scanned PDF pages"),
        ("ffprobe", "audio/video metadata and chapters"),
        ("ffmpeg", "embedded subtitles and transcript audio"),
    ] {
        let state = if tool(name) { "found" } else { "not found" };
        println!("  {name:<12} {state:<10} {purpose}");
    }
    println!("Transcripts (--transcript):");
    for (name, state) in anymd_formats::asr::status_lines() {
        println!("  {name:<14} {state}");
    }
    if pro::current_license().is_some() {
        println!(
            "anymd Pro ({} once): active (cite_check, video_timeline, render_frame)",
            env!("ANYMD_PRO_SHORT_PRICE")
        );
    } else {
        println!("  {}", pro::discovery_hint());
    }
}

async fn serve() -> anyhow::Result<()> {
    anymd_formats::cache::prune_images_daily();
    let source_access = SourceAccessPolicy::from_process().map_err(anyhow::Error::msg)?;
    if source_access.is_restricted() {
        eprintln!(
            "[anymd] Filesystem allowlist enabled for {} root(s)",
            source_access.allowed_dir_count()
        );
    }

    if http_transport::transport_from_env().is_some() {
        return http_transport::serve_http(http_transport::HttpConfig::from_env(), source_access)
            .await;
    }

    let server = PdfReaderMcp::with_source_access(source_access);
    let discover_payload = discover_compat::discover_result_value(&server.get_info());
    let (stdin, stdout) = rmcp::transport::stdio();
    let transport = discover_compat::DiscoverAwareTransport::new(
        AsyncRwTransport::new_server(stdin, stdout),
        discover_payload,
    );
    let service = server.serve(transport).await?;
    service.waiting().await?;
    Ok(())
}
