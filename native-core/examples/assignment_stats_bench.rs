use std::{hint::black_box, time::Instant};

use studysync_native::{assignment_stats, assignment_stats_rust};

fn measure<F, R>(flags: &[u8], iterations: usize, mut calculate: F) -> u128
where
    F: FnMut(&[u8]) -> R,
    R: Copy,
{
    for _ in 0..5 {
        black_box(calculate(black_box(flags)));
    }

    let started = Instant::now();
    for _ in 0..iterations {
        black_box(calculate(black_box(flags)));
    }
    started.elapsed().as_nanos() / iterations as u128
}

fn main() {
    println!("assignments,rust_ns_per_call,cpp_ns_per_call,cpp_over_rust");
    for size in [16_usize, 256, 4_096, 65_536, 1_000_000] {
        let flags = (0..size)
            .map(|index| u8::from(index % 3 == 0))
            .collect::<Vec<_>>();
        let iterations = (2_000_000 / size.max(1)).clamp(20, 20_000);
        let rust_ns = measure(&flags, iterations, assignment_stats_rust);
        let cpp_ns = measure(&flags, iterations, assignment_stats);
        let ratio = cpp_ns as f64 / rust_ns.max(1) as f64;

        println!("{size},{rust_ns},{cpp_ns},{ratio:.3}");
    }
}
