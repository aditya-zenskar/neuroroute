package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type Payment struct {
	ID        string  `json:"id"`
	UserID    int     `json:"user_id"`
	Amount    float64 `json:"amount"`
	Currency  string  `json:"currency"`
	Status    string  `json:"status"`
	CreatedAt string  `json:"created_at"`
}

type ChargeRequest struct {
	UserID   int     `json:"user_id"`
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
}

var (
	paymentsMu sync.RWMutex
	payments   = map[string]Payment{
		"pay_001": {ID: "pay_001", UserID: 1, Amount: 99.99, Currency: "USD", Status: "completed", CreatedAt: "2024-01-15"},
		"pay_002": {ID: "pay_002", UserID: 2, Amount: 249.50, Currency: "USD", Status: "completed", CreatedAt: "2024-01-16"},
		"pay_003": {ID: "pay_003", UserID: 3, Amount: 19.99, Currency: "EUR", Status: "pending", CreatedAt: "2024-01-17"},
		"pay_004": {ID: "pay_004", UserID: 1, Amount: 499.00, Currency: "USD", Status: "completed", CreatedAt: "2024-01-18"},
		"pay_005": {ID: "pay_005", UserID: 4, Amount: 75.00, Currency: "GBP", Status: "failed", CreatedAt: "2024-01-19"},
	}
	paymentCounter = 6
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "9002"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/payments/charge", handleCharge)
	mux.HandleFunc("/payments/history", handleHistory)
	mux.HandleFunc("/payments/", handlePayment)

	log.Printf("Payment Service starting on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}

func simulateWork() {
	// Payments are slower — simulate real processing
	latency := rand.Intn(60) + 20 // 20-80ms
	time.Sleep(time.Duration(latency) * time.Millisecond)
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "ok", "service": "payment-service"})
}

func handleCharge(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}

	var req ChargeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid request body"})
		return
	}

	if req.Amount <= 0 {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "amount must be positive"})
		return
	}
	if req.Currency == "" {
		req.Currency = "USD"
	}

	paymentsMu.Lock()
	id := fmt.Sprintf("pay_%03d", paymentCounter)
	paymentCounter++
	p := Payment{
		ID: id, UserID: req.UserID, Amount: req.Amount,
		Currency: req.Currency, Status: "completed",
		CreatedAt: time.Now().Format("2006-01-02"),
	}
	payments[id] = p
	paymentsMu.Unlock()

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"payment_id":    p.ID,
		"status":        p.Status,
		"amount":        p.Amount,
		"currency":      p.Currency,
		"transaction_id": fmt.Sprintf("txn_%d", rand.Intn(9999999)),
	})
}

func handleHistory(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	paymentsMu.RLock()
	list := make([]Payment, 0, len(payments))
	for _, p := range payments {
		list = append(list, p)
	}
	paymentsMu.RUnlock()

	json.NewEncoder(w).Encode(map[string]interface{}{
		"payments": list,
		"total":    len(list),
	})
}

func handlePayment(w http.ResponseWriter, r *http.Request) {
	simulateWork()
	w.Header().Set("Content-Type", "application/json")

	id := strings.TrimPrefix(r.URL.Path, "/payments/")
	paymentsMu.RLock()
	p, ok := payments[id]
	paymentsMu.RUnlock()

	if !ok {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]string{"error": fmt.Sprintf("payment %s not found", id)})
		return
	}
	json.NewEncoder(w).Encode(p)
}

