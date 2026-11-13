#include <cstddef>
#include <cstdint>

extern "C" std::size_t studysync_count_completed(
    const std::uint8_t* values,
    std::size_t length
) noexcept {
    std::size_t completed = 0;
    for (std::size_t index = 0; index < length; ++index) {
        completed += values[index] != 0;
    }
    return completed;
}