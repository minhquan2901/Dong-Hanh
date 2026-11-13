use std::ffi::c_uchar;

#[link(name = "studysync_assignment_stats", kind = "static")]
unsafe extern "C" {
    fn studysync_count_completed(values: *const c_uchar, length: usize) -> usize;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AssignmentStats {
    pub total: usize,
    pub completed: usize,
    pub pending: usize,
    pub completion_rate: u8,
}

pub fn assignment_stats(completed_flags: &[u8]) -> AssignmentStats {
    let completed =
        unsafe { studysync_count_completed(completed_flags.as_ptr(), completed_flags.len()) };
    stats_from_counts(completed_flags.len(), completed)
}

pub fn assignment_stats_rust(completed_flags: &[u8]) -> AssignmentStats {
    let completed = completed_flags.iter().filter(|value| **value != 0).count();
    stats_from_counts(completed_flags.len(), completed)
}

fn stats_from_counts(total: usize, completed: usize) -> AssignmentStats {
    let completion_rate = if total == 0 {
        0
    } else {
        ((completed as f64 / total as f64) * 100.0).round_ties_even() as u8
    };

    AssignmentStats {
        total,
        completed,
        pending: total - completed,
        completion_rate,
    }
}

#[cfg(feature = "python")]
mod python {
    use pyo3::prelude::*;

    use super::assignment_stats;

    #[pyfunction(name = "assignment_stats")]
    fn py_assignment_stats(completed_flags: Vec<u8>) -> (usize, usize, usize, u8) {
        let stats = assignment_stats(&completed_flags);
        (
            stats.total,
            stats.completed,
            stats.pending,
            stats.completion_rate,
        )
    }

    #[pymodule]
    fn studysync_native(module: &Bound<'_, PyModule>) -> PyResult<()> {
        module.add_function(wrap_pyfunction!(py_assignment_stats, module)?)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{AssignmentStats, assignment_stats, assignment_stats_rust};

    #[test]
    fn computes_empty_assignment_stats() {
        assert_eq!(
            assignment_stats(&[]),
            AssignmentStats {
                total: 0,
                completed: 0,
                pending: 0,
                completion_rate: 0,
            }
        );
    }

    #[test]
    fn computes_counts_and_completion_rate() {
        assert_eq!(
            assignment_stats(&[1, 0, 1, 0]),
            AssignmentStats {
                total: 4,
                completed: 2,
                pending: 2,
                completion_rate: 50,
            }
        );
    }

    #[test]
    fn matches_python_ties_to_even_rounding() {
        assert_eq!(
            assignment_stats(&[1, 0, 0, 0, 0, 0, 0, 0]).completion_rate,
            12
        );
        assert_eq!(
            assignment_stats(&[1, 1, 1, 0, 0, 0, 0, 0]).completion_rate,
            38
        );
    }

    #[test]
    fn cpp_kernel_matches_the_rust_reference_for_all_small_inputs() {
        for length in 0..=12 {
            for mask in 0..(1_u16 << length) {
                let flags = (0..length)
                    .map(|bit| ((mask >> bit) & 1) as u8)
                    .collect::<Vec<_>>();
                assert_eq!(assignment_stats(&flags), assignment_stats_rust(&flags));
            }
        }
    }
}
