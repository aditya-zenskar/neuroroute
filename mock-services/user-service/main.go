package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

type User struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
	Active    bool   `json:"active"`
}

var users = []User{
	{1, "Alice Chen", "alice@example.com", "admin", "2023-01-15", true},
	{2, "Bob Kumar", "bob@example.com", "user", "2023-02-20", true},
	{3, "Carol White", "carol@example.com", "user", "2023-03-10", true},
	{4, "David Park", "david@example.com", "moderator", "2023-04-05", true},
	{5, "Eva Martinez", "eva@example.com", "user", "2023-05-22", false},
	{6, "Frank Liu", "frank@example.com", "user", "2023-06-18", true},
	{7, "Grace Taylor", "grace@example.com", "admin", "2023-07-30", true},
	{8, "Henry Brown", "henry@example.com", "user", "2023-08-14", true},
	{9, "Iris Johnson", "iris@example.com", "user", "2023-09-01", false},
	{10, "James Wilson", "james@example.com", "moderator", "2023-10-11", true},
}

var requestCount atomic.Int64

// baseLatency can be increased via chaos injection from the gateway.
var baseLatency atomic.Int64

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "9001"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/users", handleUsers)
	mux.HandleFunc("/users/", handleUser)

	log.Printf("User Service starting on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}

func simulateWork(r *http.Request) {
	extra := baseLatency.Load()
	base := rand.Intn(30) + 10 // 10-40ms natural latency
	total := time.Duration(base+int(extra)) * time.Millisecond
	time.Sleep(total)
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "ok", "service": "user-service"})
}

func handleUsers(w http.ResponseWriter, r *http.Request) {
	simulateWork(r)
	requestCount.Add(1)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Request-Count", strconv.FormatInt(requestCount.Load(), 10))

	switch r.Method {
	case http.MethodGet:
		json.NewEncoder(w).Encode(map[string]interface{}{
			"users": users,
			"total": len(users),
		})
	case http.MethodPost:
		var newUser User
		if err := json.NewDecoder(r.Body).Decode(&newUser); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]string{"error": "invalid body"})
			return
		}
		newUser.ID = len(users) + 1
		newUser.CreatedAt = time.Now().Format("2006-01-02")
		users = append(users, newUser)
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(newUser)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func handleUser(w http.ResponseWriter, r *http.Request) {
	simulateWork(r)
	requestCount.Add(1)
	w.Header().Set("Content-Type", "application/json")

	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/users/"), "/")
	idStr := parts[0]
	id, err := strconv.Atoi(idStr)
	if err != nil || id < 1 || id > len(users) {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]string{"error": fmt.Sprintf("user %s not found", idStr)})
		return
	}
	user := users[id-1]
	w.Header().Set("X-Request-Count", strconv.FormatInt(requestCount.Load(), 10))
	json.NewEncoder(w).Encode(user)
}
