//! `cargo xtask build` writes the Wasm module and its bindings to `src/generated/rust`,
//! with nothing but Cargo installed.

use std::error::Error;
use std::path::Path;
use std::process::{Command, ExitCode};
use std::{env, fs};

use wasm_bindgen_cli_support::Bindgen;

const TARGET: &str = "wasm32-unknown-unknown";

fn main() -> ExitCode {
  let outcome = match env::args().nth(1).as_deref() {
    Some("build") => build(),
    _ => Err("usage: cargo xtask build".into()),
  };
  match outcome {
    Ok(()) => ExitCode::SUCCESS,
    Err(error) => {
      eprintln!("{error}");
      ExitCode::FAILURE
    }
  }
}

fn build() -> Result<(), Box<dyn Error>> {
  let root = Path::new(env!("CARGO_MANIFEST_DIR"))
    .parent()
    .ok_or("the workspace folder is missing")?;
  let target = root.join("target");
  let status = Command::new(env::var("CARGO").unwrap_or_else(|_| "cargo".into()))
    .current_dir(root)
    .args(["build", "--release", "--package", "sort-race", "--lib"])
    .args(["--target", TARGET, "--target-dir"])
    .arg(&target)
    .status()?;
  if !status.success() {
    return Err("the Wasm build failed".into());
  }

  let out = root.join("../src/generated/rust");
  if out.exists() {
    fs::remove_dir_all(&out)?;
  }
  Bindgen::new()
    .input_path(target.join(TARGET).join("release/sort_race.wasm"))
    .web(true)?
    .typescript(true)
    .remove_name_section(true)
    .remove_producers_section(true)
    .generate(&out)?;
  Ok(())
}
