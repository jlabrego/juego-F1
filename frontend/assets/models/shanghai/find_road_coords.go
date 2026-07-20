package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
)

type Accessor struct {
	BufferView    int    `json:"bufferView"`
	ComponentType int    `json:"componentType"`
	Count         int    `json:"count"`
	Type          string `json:"type"`
}

type BufferView struct {
	Buffer     int `json:"buffer"`
	ByteLength int `json:"byteLength"`
	ByteOffset int `json:"byteOffset"`
}

type Buffer struct {
	ByteLength int `json:"byteLength"`
}

type Mesh struct {
	Name       string      `json:"name"`
	Primitives []Primitive `json:"primitives"`
}

type Primitive struct {
	Attributes map[string]int `json:"attributes"`
	Material   *int           `json:"material"`
}

type Node struct {
	Name string `json:"name"`
	Mesh *int   `json:"mesh"`
}

type GLTFMetadata struct {
	Accessors   []Accessor   `json:"accessors"`
	BufferViews []BufferView `json:"bufferViews"`
	Buffers     []Buffer     `json:"buffers"`
	Meshes      []Mesh       `json:"meshes"`
	Nodes       []Node       `json:"nodes"`
}

func main() {
	glbPath := filepath.Join(".", "shanghai-international-circuit-2018-layout", "source", "shanghai_compressed.glb")
	fmt.Println("Reading GLB:", glbPath)

	file, err := os.Open(glbPath)
	if err != nil {
		fmt.Println("Error opening file:", err)
		return
	}
	defer file.Close()

	header := make([]byte, 12)
	_, _ = file.Read(header)
	magic := string(header[0:4])
	if magic != "glTF" {
		fmt.Println("Invalid GLB magic")
		return
	}

	// 1. Read JSON Chunk
	chunkHeader := make([]byte, 8)
	_, _ = file.Read(chunkHeader)
	chunkLength := binary.LittleEndian.Uint32(chunkHeader[0:4])
	
	jsonBytes := make([]byte, chunkLength)
	_, _ = io.ReadFull(file, jsonBytes)

	var gltf GLTFMetadata
	_ = json.Unmarshal(jsonBytes, &gltf)

	// 2. Read Binary Chunk
	_, err = file.Read(chunkHeader)
	if err != nil {
		fmt.Println("No binary chunk found")
		return
	}
	binLength := binary.LittleEndian.Uint32(chunkHeader[0:4])
	fmt.Printf("Binary Chunk Length: %d\n", binLength)

	binBytes := make([]byte, binLength)
	_, _ = io.ReadFull(file, binBytes)

	fmt.Printf("Meshes: %d, Accessors: %d, BufferViews: %d\n", len(gltf.Meshes), len(gltf.Accessors), len(gltf.BufferViews))

	// Find the mesh 'frd_shanghai' or index 0
	if len(gltf.Meshes) == 0 {
		fmt.Println("No meshes found")
		return
	}

	mesh := gltf.Meshes[0]
	fmt.Printf("Mesh Name: %s, Primitives: %d\n", mesh.Name, len(mesh.Primitives))

	// Let's analyze the bounding boxes of the primitives to see their dimensions
	type Vec3 struct {
		X, Y, Z float32
	}

	for pIdx, prim := range mesh.Primitives {
		posAccessorIdx, ok := prim.Attributes["POSITION"]
		if !ok {
			continue
		}

		accessor := gltf.Accessors[posAccessorIdx]
		bufferView := gltf.BufferViews[accessor.BufferView]
		
		offset := bufferView.ByteOffset
		length := bufferView.ByteLength

		fmt.Printf("Prim %d - Accessor count: %d, BufferView offset: %d, length: %d\n", pIdx, accessor.Count, offset, length)

		// Read coordinates
		minX, maxX := float32(math.MaxFloat32), float32(-math.MaxFloat32)
		minY, maxY := float32(math.MaxFloat32), float32(-math.MaxFloat32)
		minZ, maxZ := float32(math.MaxFloat32), float32(-math.MaxFloat32)

		// Read binary float32 positions
		for i := 0; i < accessor.Count; i++ {
			byteIdx := offset + i*12
			if byteIdx+12 > len(binBytes) {
				break
			}
			x := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx : byteIdx+4]))
			y := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx+4 : byteIdx+8]))
			z := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx+8 : byteIdx+12]))

			if x < minX { minX = x }
			if x > maxX { maxX = x }
			if y < minY { minY = y }
			if y > maxY { maxY = y }
			if z < minZ { minZ = z }
			if z > maxZ { maxZ = z }
		}

		fmt.Printf("  Bounds: X[%f to %f], Y[%f to %f], Z[%f to %f]\n", minX, maxX, minY, maxY, minZ, maxZ)
		
		// If the Y range is very flat (e.g. Y is close to 0) and the XZ range is large, this is likely part of the track asphalt or road!
		// Let's print out the first 5 vertices of this primitive as examples
		fmt.Printf("  Sample verts:\n")
		for i := 0; i < 5; i++ {
			byteIdx := offset + i*12
			if byteIdx+12 > len(binBytes) {
				break
			}
			x := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx : byteIdx+4]))
			y := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx+4 : byteIdx+8]))
			z := math.Float32frombits(binary.LittleEndian.Uint32(binBytes[byteIdx+8 : byteIdx+12]))
			fmt.Printf("    [%d]: %f, %f, %f\n", i, x, y, z)
		}
	}
}
