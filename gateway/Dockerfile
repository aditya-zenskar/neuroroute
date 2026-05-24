FROM golang:1.22-alpine AS builder
WORKDIR /app
COPY go.mod ./
COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o gateway ./cmd

FROM alpine:3.19
RUN apk --no-cache add ca-certificates tzdata
WORKDIR /app
COPY --from=builder /app/gateway .
COPY config.yaml .
RUN addgroup -S gateway && adduser -S gateway -G gateway
USER gateway
EXPOSE 8080
ENTRYPOINT ["./gateway"]
