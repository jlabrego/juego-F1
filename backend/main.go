package main

import (
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all for development
	},
}

// TelemetryPayload represents the structure we receive from the frontend
type TelemetryPayload struct {
	Timestamp int64   `json:"timestamp"`
	Speed     int     `json:"speed"`
	RPM       int     `json:"rpm"`
	Gear      interface{} `json:"gear"` // can be int or string "N"
	Throttle  int     `json:"throttle"`
	Brake     int     `json:"brake"`
	Steering  float64 `json:"steering"`
	PosX      float64 `json:"posX"`
	PosY      float64 `json:"posY"`
	PosZ      float64 `json:"posZ"`
	RotY      float64 `json:"rotY"`
}

// Global registry for all connected clients
var (
	clients   = make(map[*websocket.Conn]bool)
	clientsMu sync.Mutex
)

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}

	clientsMu.Lock()
	clients[conn] = true
	clientsMu.Unlock()

	defer func() {
		clientsMu.Lock()
		delete(clients, conn)
		clientsMu.Unlock()
		conn.Close()
		log.Println("Client disconnected")
	}()

	log.Println("Client connected to telemetry stream")

	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			log.Println("Read error:", err)
			break
		}

		// Broadcast message to all other connected clients (subscribers)
		clientsMu.Lock()
		for client := range clients {
			if client != conn {
				err := client.WriteMessage(websocket.TextMessage, message)
				if err != nil {
					log.Println("Broadcast error to client:", err)
					client.Close()
					delete(clients, client)
				}
			}
		}
		clientsMu.Unlock()
	}
}

func statusLogger() {
	for {
		time.Sleep(5 * time.Second)
		clientsMu.Lock()
		numClients := len(clients)
		clientsMu.Unlock()
		log.Printf("[Status] Server active. Connected telemetry clients: %d\n", numClients)
	}
}

func main() {
	// 1. Serve static frontend files
	fs := http.FileServer(http.Dir("../frontend"))
	http.Handle("/", fs)

	// 2. Specific routes for Race Engineer Dashboard / Telemetry Center
	http.HandleFunc("/telemetry", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "../frontend/telemetry.html")
	})
	http.HandleFunc("/dashboard", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "../frontend/telemetry.html")
	})

	// 3. WebSocket endpoint for telemetry
	http.HandleFunc("/ws", handleWebSocket)

	port := "8081"
	fmt.Printf("Starting APEX Telemetry Backend on http://localhost:%s\n", port)
    
	go statusLogger()
    
	err := http.ListenAndServe(":"+port, nil)
	if err != nil {
		log.Fatal("ListenAndServe:", err)
	}
}
