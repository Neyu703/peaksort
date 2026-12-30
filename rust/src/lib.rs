//! Sorting algorithms that count their work, mirrored one to one by `python/sortrace`.

pub mod data;
pub mod engine;
pub mod sorts;
pub mod tracker;

#[cfg(target_arch = "wasm32")]
mod web;
