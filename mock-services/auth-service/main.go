package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"log"
	mathrand "math/rand"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type TokenRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type VerifyRequest struct {
	Token string `json:"token"`
}

type TokenResponse struct {
	Token     string `json:"token"`
	ExpiresAt string `json:"expires_at"`
	UserID    int    `json:"user_id"`
	Role      string `json:"role"`
}

var (
	tokensMu sync.RWMutex
	tokens   = map[string]TokenResponse{}
)

var accounts = map[string]struct {
	Password string
	UserID   int
	Role     string
}{
	"alice": {"pass123", 1, "admin"},
	"bob":   {"pass456", 2, "user"},
	"carol": {"pass789", 3, "user"},
	"demo":  {"demo", 99, "user"},
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "9003"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/auth/token", handleToken)
	mux.HandleFunc("/auth/verify", handleVerify)
	mux.HandleFunc("/auth/me", handleMe)

	log.Printf("Auth Service starting on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}

func simulateWork() {
	latency := mathrand.Intn(20) + 5 // 5-25ms (auth is fast)
	time.Sleep(time.Duration(latency) * time.Millisecond)
}

func generateToken() string {
	b := make([]byte, 32)
	rand.Read(b)
	return base64.URLEncoding.EncodeToString(b)
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "ok", "service": "auth-service"})
}

func handleToken(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}

	var req TokenRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid request"})
		return
	}

	account, ok := accounts[strings.ToLower(req.Username)]
	if !ok || account.Password != req.Password {
		// Also accept demo/demo for easy testing.
		if !(req.Username == "demo" && req.Password == "demo") {
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(map[string]string{"error": "invalid credentials"})
			return
		}
	}

	token := generateToken()
	resp := TokenResponse{
		Token:     token,
		ExpiresAt: time.Now().Add(24 * time.Hour).Format(time.RFC3339),
		UserID:    account.UserID,
		Role:      account.Role,
	}

	tokensMu.Lock()
	tokens[token] = resp
	tokensMu.Unlock()

	json.NewEncoder(w).Encode(resp)
}

func handleVerify(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	var req VerifyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid request"})
		return
	}

	tokensMu.RLock()
	resp, ok := tokens[req.Token]
	tokensMu.RUnlock()

	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"valid": "false", "error": "token not found"})
		return
	}

	json.NewEncoder(w).Encode(map[string]interface{}{
		"valid":   true,
		"user_id": resp.UserID,
		"role":    resp.Role,
	})
}

func handleMe(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	authHeader := r.Header.Get("Authorization")
	token := strings.TrimPrefix(authHeader, "Bearer ")

	tokensMu.RLock()
	resp, ok := tokens[token]
	tokensMu.RUnlock()

	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "unauthorized"})
		return
	}

	json.NewEncoder(w).Encode(map[string]interface{}{
		"user_id": resp.UserID,
		"role":    resp.Role,
	})
}
