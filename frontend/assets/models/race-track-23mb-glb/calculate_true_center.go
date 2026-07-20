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
	Matrix      []float64 `json:"matrix"`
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
	file := "C:/Users/Jessica Abrego/.gemini/antigravity/scratch/apex-telemetry/frontend/assets/models/race-track-23mb-glb/source/track.glb"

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

	// Build parent map
	nNodes := len(gltf.Nodes)
	parentMap := make(map[int]int)
	for i := 0; i < nNodes; i++ {
		for _, child := range gltf.Nodes[i].Children {
			parentMap[child] = i
		}
	}

	// Calculate absolute matrix or translation for a node
	getNodeWorldTranslation := func(nodeIdx int) [3]float64 {
		var pos [3]float64
		curr := nodeIdx
		for {
			node := gltf.Nodes[curr]
			if len(node.Translation) == 3 {
				pos[0] += node.Translation[0]
				pos[1] += node.Translation[1]
				pos[2] += node.Translation[2]
			} else if len(node.Matrix) == 16 {
				pos[0] += node.Matrix[12]
				pos[1] += node.Matrix[13]
				pos[2] += node.Matrix[14]
			}
			parent, ok := parentMap[curr]
			if !ok {
				break
			}
			curr = parent
		}
		return pos
	}

	minX, maxX := math.MaxFloat64, -math.MaxFloat64
	minY, maxY := math.MaxFloat64, -math.MaxFloat64
	minZ, maxZ := math.MaxFloat64, -math.MaxFloat64

	fmt.Println("Scanning vertices of all meshes in world space...")
	for nodeIdx, node := range gltf.Nodes {
		if node.Mesh == nil {
			continue
		}

		meshIdx := *node.Mesh
		mesh := gltf.Meshes[meshIdx]
		nodeTrans := getNodeWorldTranslation(nodeIdx)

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

				x := float64(vx) + nodeTrans[0]
				y := float64(vy) + nodeTrans[1]
				z := float64(vz) + nodeTrans[2]

				if x < minX { minX = x }
				if x > maxX { maxX = x }
				if y < minY { minY = y }
				if y > maxY { maxY = y }
				if z < minZ { minZ = z }
				if z > maxZ { maxZ = z }
			}
		}
	}

	fmt.Printf("\n=== BOUNDING BOX (TRUE WORLD SPACE) ===\n")
	fmt.Printf("X: [%.3f, %.3f] (size: %.3f)\n", minX, maxX, maxX-minX)
	fmt.Printf("Y: [%.3f, %.3f] (size: %.3f)\n", minY, maxY, maxY-minY)
	fmt.Printf("Z: [%.3f, %.3f] (size: %.3f)\n", minZ, maxZ, maxZ-minZ)

	cx := (minX + maxX) / 2
	cy := (minY + maxY) / 2
	cz := (minZ + maxZ) / 2
	fmt.Printf("\nCenter vector (Three.js center): [%.3f, %.3f, %.3f]\n", cx, cy, cz)
}
