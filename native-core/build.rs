fn main() {
    cc::Build::new()
        .cpp(true)
        .std("c++17")
        .file("cpp/assignment_stats.cpp")
        .warnings(true)
        .compile("studysync_assignment_stats");

    println!("cargo:rerun-if-changed=cpp/assignment_stats.cpp");
}
