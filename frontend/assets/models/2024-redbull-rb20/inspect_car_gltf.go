package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
)

type Accessor struct {
	BufferView    int    `json:"bufferView"`
	ByteOffset    int    `json:"byteOffset"`
	ComponentType int    `json:"componentType"`
	Count         int    `json:"count"`
	Type          string `json:"type"`
}

type BufferView struct {
	Buffer     int `json:"buffer"`
	ByteLength int `json:"byteLength"`
	ByteOffset int `json:"byteOffset"`
}

type BufferStruct struct {
	ByteLength int    `json:"byteLength"`
	URI        string `json:"uri"`
}

type MeshPrimitive struct {
	Attributes map[string]int `json:"attributes"`
}

type Mesh struct {
	Name       string          `json:"name"`
	Primitives []MeshPrimitive `json:"primitives"`
}

type GLTFNode struct {
	Name        string    `json:"name"`
	Mesh        *int      `json:"mesh"`
	Translation []float64 `json:"translation"`
	Rotation    []float64 `json:"rotation"`
	Scale       []float64 `json:"scale"`
	Children    []int     `json:"children"`
}

type GLTFJson struct {
	Accessors   []Accessor     `json:"accessors"`
	BufferViews []BufferView   `json:"bufferViews"`
	Buffers     []BufferStruct `json:"buffers"`
	Meshes      []Mesh         `json:"meshes"`
	Nodes       []GLTFNode     `json:"nodes"`
}

func main() {
	file := "C:/Users/Jessica Abrego/.gemini/antigravity/scratch/apex-telemetry/frontend/assets/models/2024-redbull-rb20/source/unpacked-redbull_rb20_lod_a.glb"
	fmt.Println("Reading Car GLB in Go:", file)

	f, err := os.Open(file)
	if err != nil {
		fmt.Println("Error opening file:", err)
		return
	}
	defer f.Close()

	header := make([]byte, 12)
	io.ReadFull(f, header)

	chunkHeader := make([]byte, 8)
	io.ReadFull(f, chunkHeader)
	chunkLength := binary.LittleEndian.Uint32(chunkHeader[0:4])

	jsonBytes := make([]byte, chunkLength)
	io.ReadFull(f, jsonBytes)

	var gltf GLTFJson
	json.Unmarshal(jsonBytes, &gltf)

	// Read Chunk 1 (Binary buffer)
	io.ReadFull(f, chunkHeader)
	binLength := binary.LittleEndian.Uint32(chunkHeader[0:4])
	binBytes := make([]byte, binLength)
	io.ReadFull(f, binBytes)

	minX, maxX := math.MaxFloat64, -math.MaxFloat64
	minY, maxY := math.MaxFloat64, -math.MaxFloat64
	minZ, maxZ := math.MaxFloat64, -math.MaxFloat64

	fmt.Println("Scanning vertices of car meshes to compute bounding box...")
	for _, mesh := range gltf.Meshes {
		for _, prim := range mesh.Primitives {
			posAccessorIdx, ok := prim.Attributes["POSITION"]
			if !ok {
				continue
			}

			accessor := gltf.Accessors[posAccessorIdx]
			bufView := gltf.BufferViews[accessor.BufferView]
			
			startOffset := bufView.ByteOffset + accessor.ByteOffset
			count := accessor.Count

			reader := bytes.NewReader(binBytes[startOffset:])
			for i := 0; i < count; i++ {
				var vx, vy, vz float32
				binary.Read(reader, binary.LittleEndian, &vx)
				binary.Read(reader, binary.LittleEndian, &vy)
				binary.Read(reader, binary.LittleEndian, &vz)

				x, y, z := float64(vx), float64(vy), float64(vz)

				if x < minX { minX = x }
				if x > maxX { maxX = x }
				if y < minY { minY = y }
				if y > maxY { maxY = y }
				if z < minZ { minZ = z }
				if z > maxZ { maxZ = z }
			}
		}
	}

	fmt.Printf("\n=== CAR BOUNDING BOX (RAW LOCAL SPACE) ===\n")
	fmt.Printf("X (width):  [%.3f, %.3f] (size: %.3f)\n", minX, maxX, maxX-minX)
	fmt.Printf("Y (height): [%.3f, %.3f] (size: %.3f)\n", minY, maxY, maxY-minY)
	fmt.Printf("Z (length): [%.3f, %.3f] (size: %.3f)\n", minZ, maxZ, maxZ-minZ)

	cx := (minX + maxX) / 2
	cy := (minY + maxY) / 2
	cz := (minZ + maxZ) / 2
	fmt.Printf("\nCenter vector: [%.3f, %.3f, %.3f]\n", cx, cy, cz)

	fmt.Println("\n=== TOP 20 NODE NAMES ===")
	limit := 50
	if len(gltf.Nodes) < limit {
		limit = len(gltf.Nodes)
	}
	for i := 0; i < limit; i++ {
		node := gltf.Nodes[i]
		meshName := "None"
		if node.Mesh != nil && *node.Mesh < len(gltf.Meshes) {
			meshName = gltf.Meshes[*node.Mesh].Name
		}
		fmt.Printf("Node %d: %q - Mesh: %q, translation: %v, rotation: %v, scale: %v\n", i, node.Name, meshName, node.Translation, node.Rotation, node.Scale)
	}
}
