//! The app data a standalone bundle carries next to the prebuilt player.
//!
//! Layout: `[header length: u32][header JSON][file bytes...][payload length: u64][sha256][magic]`.
//! The fixed-size trailer lets the same bytes live at the end of an executable or in their own file.

use std::{
    collections::BTreeMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::html_app::HtmlApp;

const MAGIC: &[u8; 8] = b"RFAPP\0\0\x01";
const TRAILER_BYTES: u64 = 8 + 32 + 8;
/// macOS keeps the payload beside the executable: appending to a Mach-O file breaks its signature.
pub const RESOURCE_NAME: &str = "app.rfapp";

#[derive(Debug, Deserialize, Serialize)]
struct Header {
    id: String,
    title: String,
    files: Vec<(String, u64)>,
}

pub fn encode(app: &HtmlApp) -> Vec<u8> {
    let header = serde_json::to_vec(&Header {
        id: app.id.clone(),
        title: app.title.clone(),
        files: app
            .files
            .iter()
            .map(|(path, bytes)| (path.clone(), bytes.len() as u64))
            .collect(),
    })
    .expect("payload header");
    let mut payload = Vec::new();
    payload.extend((header.len() as u32).to_le_bytes());
    payload.extend(header);
    for bytes in app.files.values() {
        payload.extend(bytes);
    }
    let digest = Sha256::digest(&payload);
    let length = payload.len() as u64;
    payload.extend(length.to_le_bytes());
    payload.extend(digest.as_slice());
    payload.extend(MAGIC);
    payload
}

/// Reads a payload from the end of `path`. Returns `None` when the file does not carry one.
pub fn read(path: &Path) -> Result<Option<HtmlApp>, String> {
    let fail = |error: std::io::Error| format!("cannot read '{}': {error}", path.display());
    let mut file = File::open(path).map_err(fail)?;
    let size = file.metadata().map_err(fail)?.len();
    if size < TRAILER_BYTES {
        return Ok(None);
    }
    let mut trailer = [0_u8; TRAILER_BYTES as usize];
    file.seek(SeekFrom::Start(size - TRAILER_BYTES))
        .map_err(fail)?;
    file.read_exact(&mut trailer).map_err(fail)?;
    if &trailer[40..] != MAGIC {
        return Ok(None);
    }
    let length = u64::from_le_bytes(trailer[..8].try_into().expect("eight bytes"));
    let start = (size - TRAILER_BYTES)
        .checked_sub(length)
        .ok_or("the bundled app is damaged: impossible length")?;
    file.seek(SeekFrom::Start(start)).map_err(fail)?;
    let mut payload = vec![0_u8; length as usize];
    file.read_exact(&mut payload).map_err(fail)?;
    if Sha256::digest(&payload).as_slice() != &trailer[8..40] {
        return Err("the bundled app is damaged: its checksum does not match".into());
    }
    decode(&payload).map(Some)
}

fn decode(payload: &[u8]) -> Result<HtmlApp, String> {
    let damaged = || "the bundled app is damaged".to_string();
    let (length, rest) = payload.split_first_chunk::<4>().ok_or_else(damaged)?;
    let (header, mut rest) = rest
        .split_at_checked(u32::from_le_bytes(*length) as usize)
        .ok_or_else(damaged)?;
    let header: Header = serde_json::from_slice(header).map_err(|_| damaged())?;
    let mut files = BTreeMap::new();
    for (path, length) in header.files {
        let length = usize::try_from(length).map_err(|_| damaged())?;
        let (bytes, remaining) = rest.split_at_checked(length).ok_or_else(damaged)?;
        files.insert(path, bytes.to_vec());
        rest = remaining;
    }
    let mut app = HtmlApp::from_files(&header.id, files)?;
    app.id = header.id;
    app.title = header.title;
    Ok(app)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn round_trips_after_an_executable_and_rejects_damage() {
        let app = HtmlApp::from_files(
            "habit",
            BTreeMap::from([
                ("index.html".into(), b"<title>Habit</title>".to_vec()),
                ("a/b.bin".into(), vec![0, 1, 2, 255]),
            ]),
        )
        .unwrap();
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("player");
        fs::write(&path, b"\x7fELF just a program").unwrap();
        assert!(read(&path).unwrap().is_none());

        let mut bytes = fs::read(&path).unwrap();
        bytes.extend(encode(&app));
        fs::write(&path, &bytes).unwrap();
        let loaded = read(&path).unwrap().unwrap();
        assert_eq!(
            (loaded.id.as_str(), loaded.title.as_str()),
            ("habit", "Habit")
        );
        assert_eq!(loaded.files, app.files);
        assert_eq!(loaded.content_hash, app.content_hash);

        let middle = bytes.len() - TRAILER_BYTES as usize - 1;
        bytes[middle] ^= 1;
        fs::write(&path, &bytes).unwrap();
        assert!(read(&path).unwrap_err().contains("checksum"));
    }
}
