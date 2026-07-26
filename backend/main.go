package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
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
	Timestamp          int64       `json:"timestamp"`
	Speed              int         `json:"speed"`
	RPM                int         `json:"rpm"`
	Gear               interface{} `json:"gear"` // can be int or string "N"
	Throttle           float64     `json:"throttle"`
	Brake              float64     `json:"brake"`
	Steering           float64     `json:"steering"`
	PosX               float64     `json:"posX"`
	PosY               float64     `json:"posY"`
	PosZ               float64     `json:"posZ"`
	RotY               float64     `json:"rotY"`
	AutopilotActive    int         `json:"autopilotActive"`
	AutopilotMode      string      `json:"autopilotMode"`
	AutopilotLatency   int         `json:"autopilotLatency"`
	AutopilotReasoning string      `json:"autopilotReasoning"`
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}
	defer conn.Close()

	log.Println("Client connected to telemetry stream")

	messageCount := 0
	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			log.Println("Read error:", err)
			break
		}

		var payload TelemetryPayload
		err = json.Unmarshal(message, &payload)
		if err != nil {
			var logMsg map[string]interface{}
			if err2 := json.Unmarshal(message, &logMsg); err2 == nil {
				if msg, ok := logMsg["log"].(string); ok {
					log.Println("[Browser Log]", msg)
					continue
				}
			}
			log.Println("JSON Unmarshal error:", err)
			continue
		}

		messageCount++
		if messageCount%150 == 0 {
			if payload.AutopilotActive == 1 {
				log.Printf("[Autopilot Active] Speed: %d km/h | Mode: %s | Latency: %d ms | Reasoning: %s\n",
					payload.Speed, payload.AutopilotMode, payload.AutopilotLatency, payload.AutopilotReasoning)
			} else {
				log.Printf("[Manual Mode] Speed: %d km/h | Gear: %v | PosX: %.2f | PosZ: %.2f\n",
					payload.Speed, payload.Gear, payload.PosX, payload.PosZ)
			}
		}
	}
	log.Println("Client disconnected")
}

func statusLogger() {
    for {
        time.Sleep(5 * time.Second)
        log.Println("[Status] Backend is running smoothly, waiting for telemetry...")
    }
}

func main() {
	// 1. Serve static frontend files
	fs := http.FileServer(http.Dir("../frontend"))
	http.Handle("/", fs)

	// 2. WebSocket endpoint for telemetry
	http.HandleFunc("/ws", handleWebSocket)

	port := "8081"
	fmt.Printf("Starting APEX Telemetry Backend on http://localhost:%s\n", port)
    
    go statusLogger()
    
	err := http.ListenAndServe(":"+port, nil)
	if err != nil {
		log.Fatal("ListenAndServe:", err)
	}
}
