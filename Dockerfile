# Build stage: compile a static binary with public/ and content/ embedded.
FROM golang:1.26-alpine AS build
WORKDIR /src

COPY go.mod main.go ./
COPY public ./public
COPY content ./content

# TARGETOS/TARGETARCH are supplied automatically by BuildKit/buildx.
RUN CGO_ENABLED=0 GOOS="${TARGETOS:-linux}" ${TARGETARCH:+GOARCH=$TARGETARCH} \
    go build -trimpath -ldflags="-s -w" -o /out/banking-walkthrough .

# Runtime stage: Alpine provides BusyBox wget for container healthchecks.
# Numeric non-root UID/GID needs no RUN step, so cross-arch builds avoid emulation.
FROM alpine:3.25
ENV PORT=8080

COPY --from=build /out/banking-walkthrough /usr/local/bin/banking-walkthrough

USER 10001:10001
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1

ENTRYPOINT ["/usr/local/bin/banking-walkthrough"]
