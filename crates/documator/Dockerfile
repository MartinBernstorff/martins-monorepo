# Build from the root of the repository: docker build --file crates/documator/Dockerfile .
# Keep the version of Rust the same as in rust-toolchain.toml.
FROM rust:1.101.0-slim-trixie AS build
WORKDIR /repo
COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
COPY crates crates
RUN cargo build --release --locked --package documator

FROM debian:trixie-20261218-slim
COPY --from=build /repo/target/release/documator /usr/local/bin/
USER 1000:1000
ENTRYPOINT ["documator"]
