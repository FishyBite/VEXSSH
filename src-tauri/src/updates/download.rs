use super::{error, MAX_PACKAGE};
use reqwest::{blocking::Client, header::LOCATION, redirect::Policy, StatusCode, Url};
use semver::Version;
use std::{
    fs::File,
    io::{self, Read, Seek, Write},
    time::{Duration, Instant},
};

const MAX_REDIRECTS: usize = 4;
const DEADLINE: Duration = Duration::from_secs(10 * 60);

pub(super) fn requested_version(tag: &str, current: &str) -> Result<Version, String> {
    let version = tag
        .strip_prefix('v')
        .filter(|v| v.len() <= 64)
        .and_then(|v| Version::parse(v).ok())
        .filter(|v| v.pre.is_empty() && v.build.is_empty())
        .ok_or("Choose a stable VEXSSH release tag")?;
    if version <= Version::parse(current).map_err(|_| error("The installed version is invalid"))? {
        return Err(error("Choose a newer stable VEXSSH version"));
    }
    Ok(version)
}

fn asset_url(version: &Version) -> Url {
    Url::parse(&format!("https://github.com/FishyBite/VEXSSH/releases/download/v{version}/VEXSSH-{version}-Windows-x64-Update.zip"))
        .expect("a validated semantic version is a valid URL segment")
}

fn allowed_redirect(url: &Url, original: &Url) -> bool {
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return false;
    }
    url == original
        || matches!(
            url.host_str(),
            Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
        ) && url.path().starts_with("/github-production-release-asset/")
}

fn copy_bounded(
    mut source: impl Read,
    destination: &mut impl Write,
    limit: u64,
    mut progress: impl FnMut(u64),
) -> Result<(), String> {
    let mut buffer = [0; 64 * 1024];
    let mut received = 0;
    let mut last_report = Instant::now();
    loop {
        let read = match source.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => count,
            Err(err) if err.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(error("The update download was interrupted. Try again.")),
        };
        received += read as u64;
        if received > limit {
            return Err(error("The update download exceeds its size limit"));
        }
        destination
            .write_all(&buffer[..read])
            .map_err(|_| error("Could not save the update download"))?;
        if last_report.elapsed() >= Duration::from_millis(160) {
            progress(received);
            last_report = Instant::now();
        }
    }
    progress(received);
    Ok(())
}

pub(super) fn fetch(
    version: &Version,
    mut progress: impl FnMut(u64, Option<u64>),
) -> Result<File, String> {
    let original = asset_url(version);
    let mut url = original.clone();
    let client = Client::builder()
        .https_only(true)
        .redirect(Policy::none())
        .referer(false)
        .connect_timeout(Duration::from_secs(15))
        .user_agent(concat!("VEXSSH/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| error("Unable to initialize a secure update download"))?;
    let deadline = Instant::now() + DEADLINE;
    for _ in 0..=MAX_REDIRECTS {
        let remaining = deadline
            .checked_duration_since(Instant::now())
            .ok_or("The update download timed out. Try again.")?;
        let response = client.get(url.clone()).timeout(remaining).send()
            .map_err(|_| error("Could not download the update from GitHub. Check the connection and try again."))?;
        if response.status().is_redirection() {
            url = response
                .headers()
                .get(LOCATION)
                .and_then(|v| v.to_str().ok())
                .and_then(|location| url.join(location).ok())
                .filter(|next| allowed_redirect(next, &original))
                .ok_or("GitHub returned an invalid update download redirect")?;
            continue;
        }
        if response.status() == StatusCode::NOT_FOUND {
            return Err(error("This release has no signed update package. Open GitHub Releases for the installer."));
        }
        if response.status() != StatusCode::OK {
            return Err(format!(
                "GitHub could not provide this update (HTTP {}).",
                response.status().as_u16()
            ));
        }
        if response
            .content_length()
            .is_some_and(|size| size > MAX_PACKAGE)
        {
            return Err(error("The update download exceeds its size limit"));
        }
        let mut file =
            tempfile::tempfile().map_err(|_| error("Could not create a temporary update file"))?;
        let total = response.content_length();
        copy_bounded(response, &mut file, MAX_PACKAGE, |count| {
            progress(count, total)
        })?;
        file.rewind()
            .map_err(|_| error("Could not read the downloaded update"))?;
        return Ok(file);
    }
    Err(error("GitHub returned too many update download redirects"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downloads_only_newer_stable_tags_from_the_official_release_and_asset_hosts() {
        for tag in [
            "1.3.4",
            "v01.3.4",
            "v1.3.4+fix",
            "v1.3.4-rc.1",
            "v1.3.4/extra",
            "v1.3.3",
        ] {
            assert!(requested_version(tag, "1.3.3").is_err());
        }
        let version = requested_version("v1.3.4", "1.3.3").unwrap();
        let original = asset_url(&version);
        assert_eq!(original.as_str(), "https://github.com/FishyBite/VEXSSH/releases/download/v1.3.4/VEXSSH-1.3.4-Windows-x64-Update.zip");
        for authority in [
            "release-assets.githubusercontent.com",
            "objects.githubusercontent.com",
        ] {
            let uri = format!(
                "https://{authority}/github-production-release-asset/123/id?signature=example"
            );
            assert!(allowed_redirect(&Url::parse(&uri).unwrap(), &original));
        }
        for uri in [
            "https://github.com/another/project/releases/download/v1/binary",
            "https://release-assets.githubusercontent.com.evil.invalid/github-production-release-asset/a",
            "https://user@release-assets.githubusercontent.com/github-production-release-asset/a",
            "http://release-assets.githubusercontent.com/github-production-release-asset/a",
            "https://release-assets.githubusercontent.com:444/github-production-release-asset/a",
            "https://127.0.0.1/file", "https://objects.githubusercontent.com/unrelated",
        ] {
            assert!(!allowed_redirect(&Url::parse(uri).unwrap(), &original));
        }
    }

    #[test]
    fn checks_the_streamed_body_size_even_without_content_length() {
        let mut bytes = Vec::new();
        copy_bounded(&b"123"[..], &mut bytes, 3, |_| {}).unwrap();
        assert_eq!(bytes, b"123");
        assert!(copy_bounded(&b"1234"[..], &mut Vec::new(), 3, |_| {}).is_err());
    }
}
