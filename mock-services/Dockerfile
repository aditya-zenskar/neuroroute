FROM golang:1.22-alpine AS builder
ARG SERVICE
WORKDIR /app
COPY ${SERVICE}/main.go .
RUN go mod init mockservice && go build -ldflags="-s -w" -o service .

FROM alpine:3.19
RUN apk --no-cache add ca-certificates
WORKDIR /app
COPY --from=builder /app/service .
RUN addgroup -S svc && adduser -S svc -G svc
USER svc
ENTRYPOINT ["./service"]
