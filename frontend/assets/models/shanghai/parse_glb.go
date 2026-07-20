package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

type Image struct {
	Name string `json:"name"`
	URI  string `json:"uri"`
}

type Material struct {
	Name string `json:"name"`
}

type GLTFMetadata struct {
	Images    []Image    `json:"images"`
	Materials []Material `json:"materials"`
}

func main() {
	glbPath := filepath.Join(".", "shanghai-international-circuit-2018-layout", "redbull_ring_2025_layout.glb")
	fmt.Println("Reading GLB:", glbPath)

	file, err := os.Open(glbPath)
	if err != nil {
		fmt.Println("Error opening file:", err)
		return
	}
	defer file.Close()

	header := make([]byte, 12)
	_, _ = file.Read(header)
	
	chunkHeader := make([]byte, 8)
	_, _ = file.Read(chunkHeader)
	chunkLength := binary.LittleEndian.Uint32(chunkHeader[0:4])
	
	jsonBytes := make([]byte, chunkLength)
	_, _ = io.ReadFull(file, jsonBytes)

	var gltf GLTFMetadata
	_ = json.Unmarshal(jsonBytes, &gltf)

	fmt.Printf("Materials: %d, Images: %d\n", len(gltf.Materials), len(gltf.Images))

	for i, mat := range gltf.Materials {
		fmt.Printf("Material %d: %s\n", i, mat.Name)
	}

	for i, img := range gltf.Images {
		fmt.Printf("Image %d: name=%s, uri=%s\n", i, img.Name, img.URI)
	}
}
