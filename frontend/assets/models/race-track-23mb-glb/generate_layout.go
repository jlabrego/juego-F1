package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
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
	Indices    *int           `json:"indices"`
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

func edgeFunction(a, b, c [2]float64) float64 {
	return (c[0]-a[0])*(b[1]-a[1]) - (c[1]-a[1])*(b[0]-a[0])
}

func isPointInTriangle(p, p0, p1, p2 [2]float64) bool {
	d1 := edgeFunction(p0, p1, p)
	d2 := edgeFunction(p1, p2, p)
	d3 := edgeFunction(p2, p0, p)

	hasNeg := (d1 < 0) || (d2 < 0) || (d3 < 0)
	hasPos := (d1 > 0) || (d2 > 0) || (d3 > 0)

	return !(hasNeg && hasPos)
}

func drawLine(img *image.RGBA, x0, y0, x1, y1 int, col color.Color) {
	dx := abs(x1 - x0)
	dy := abs(y1 - y0)
	var sx, sy int
	if x0 < x1 {
		sx = 1
	} else {
		sx = -1
	}
	if y0 < y1 {
		sy = 1
	} else {
		sy = -1
	}
	err := dx - dy

	for {
		if x0 >= 0 && x0 < 256 && y0 >= 0 && y0 < 256 {
			img.Set(x0, y0, col)
		}
		if x0 == x1 && y0 == y1 {
			break
		}
		e2 := 2 * err
		if e2 > -dy {
			err -= dy
			x0 += sx
		}
		if e2 < dx {
			err += dx
			y0 += sy
		}
	}
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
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

	// 1. Calculate bounding box center of all meshes to match Three.js viewport centering
	minX, maxX := math.MaxFloat64, -math.MaxFloat64
	minY, maxY := math.MaxFloat64, -math.MaxFloat64
	minZ, maxZ := math.MaxFloat64, -math.MaxFloat64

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

	cx := (minX + maxX) / 2.0
	cy := (minY + maxY) / 2.0
	cz := (minZ + maxZ) / 2.0
	fmt.Printf("Calculated Three.js viewport center: [%.3f, %.3f, %.3f]\n", cx, cy, cz)

	// 2. Locate the "road" mesh vertices
	var roadVertices [][3]float64
	var roadIndices []uint32

	for nodeIdx, node := range gltf.Nodes {
		if node.Name == "road" && node.Mesh != nil {
			meshIdx := *node.Mesh
			mesh := gltf.Meshes[meshIdx]
			nodeTrans := getNodeWorldTranslation(nodeIdx)

			for _, prim := range mesh.Primitives {
				posAccessorIdx, ok := prim.Attributes["POSITION"]
				if !ok {
					continue
				}

				// Extract Vertices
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

					// Align with Three.js centered scene space: subtract model center
					x := float64(vx) + nodeTrans[0] - cx
					y := float64(vy) + nodeTrans[1] - cy
					z := float64(vz) + nodeTrans[2] - cz
					roadVertices = append(roadVertices, [3]float64{x, y, z})
				}

				// Extract Indices
				if prim.Indices != nil {
					indAccessor := gltf.Accessors[*prim.Indices]
					indBufView := gltf.BufferViews[indAccessor.BufferView]
					indStart := indBufView.ByteOffset + indAccessor.ByteOffset
					indCount := indAccessor.Count

					indReader := bytes.NewReader(binBytes[indStart:])
					for i := 0; i < indCount; i++ {
						if indAccessor.ComponentType == 5123 { // UNSIGNED_SHORT
							var val uint16
							binary.Read(indReader, binary.LittleEndian, &val)
							roadIndices = append(roadIndices, uint32(val))
						} else if indAccessor.ComponentType == 5125 { // UNSIGNED_INT
							var val uint32
							binary.Read(indReader, binary.LittleEndian, &val)
							roadIndices = append(roadIndices, val)
						} else if indAccessor.ComponentType == 5121 { // UNSIGNED_BYTE
							var val uint8
							binary.Read(indReader, binary.LittleEndian, &val)
							roadIndices = append(roadIndices, uint32(val))
						}
					}
				}
			}
			break
		}
	}

	fmt.Printf("Extracted %d vertices and %d indices for the 'road' mesh.\n", len(roadVertices), len(roadIndices))

	if len(roadVertices) == 0 {
		fmt.Println("Error: Could not find 'road' mesh vertices!")
		return
	}

	// 3. Setup Projection Matrix of the Oval Spline
	// Oval bounds from trackWaypoints.js
	splineMinX := -250.0
	splineMaxX := 253.25
	splineMinZ := -150.0
	splineMaxZ := 150.0

	margin := 20.0
	canvasDim := 256.0
	worldWidth := splineMaxX - splineMinX
	worldHeight := splineMaxZ - splineMinZ

	scaleX := (canvasDim - margin*2.0) / worldWidth
	scaleZ := (canvasDim - margin*2.0) / worldHeight
	scale := math.Min(scaleX, scaleZ)

	offsetX := margin - splineMinX*scale + (canvasDim-worldWidth*scale)/2.0
	offsetZ := margin - splineMinZ*scale + (canvasDim-worldHeight*scale)/2.0

	fmt.Printf("Using Oval Spline projection parameters: scale=%.5f, offsetX=%.3f, offsetZ=%.3f\n", scale, offsetX, offsetZ)

	// 4. Create 256x256 image with transparent background
	img := image.NewRGBA(image.Rect(0, 0, 256, 256))

	white := color.RGBA{255, 255, 255, 255}

	project := func(v [3]float64) [2]float64 {
		return [2]float64{
			v[0]*scale + offsetX,
			v[2]*scale + offsetZ,
		}
	}

	// Helper to draw a projected triangle
	drawTriangle := func(v0, v1, v2 [3]float64) {
		p0 := project(v0)
		p1 := project(v1)
		p2 := project(v2)

		// Rasterize bounding box of triangle
		xMin := int(math.Floor(math.Min(p0[0], math.Min(p1[0], p2[0]))))
		xMax := int(math.Ceil(math.Max(p0[0], math.Max(p1[0], p2[0]))))
		yMin := int(math.Floor(math.Min(p0[1], math.Min(p1[1], p2[1]))))
		yMax := int(math.Ceil(math.Max(p0[1], math.Max(p1[1], p2[1]))))

		// Clamp to canvas boundaries
		if xMin < 0 { xMin = 0 }
		if xMax > 255 { xMax = 255 }
		if yMin < 0 { yMin = 0 }
		if yMax > 255 { yMax = 255 }

		// Fill inside of the triangle
		for y := yMin; y <= yMax; y++ {
			for x := xMin; x <= xMax; x++ {
				pixelCenter := [2]float64{float64(x) + 0.5, float64(y) + 0.5}
				if isPointInTriangle(pixelCenter, p0, p1, p2) {
					img.Set(x, y, white)
				}
			}
		}

		// Draw Bresenham borders to fill sub-pixel gaps between adjacent triangles
		drawLine(img, int(p0[0]), int(p0[1]), int(p1[0]), int(p1[1]), white)
		drawLine(img, int(p1[0]), int(p1[1]), int(p2[0]), int(p2[1]), white)
		drawLine(img, int(p2[0]), int(p2[1]), int(p0[0]), int(p0[1]), white)
	}

	if len(roadIndices) > 0 {
		for i := 0; i < len(roadIndices); i += 3 {
			drawTriangle(
				roadVertices[roadIndices[i]],
				roadVertices[roadIndices[i+1]],
				roadVertices[roadIndices[i+2]],
			)
		}
	} else {
		for i := 0; i < len(roadVertices); i += 3 {
			drawTriangle(
				roadVertices[i],
				roadVertices[i+1],
				roadVertices[i+2],
			)
		}
	}

	// 5. Save generated image over racetrack_layout.png
	outputPath := "C:/Users/Jessica Abrego/.gemini/antigravity/scratch/apex-telemetry/frontend/assets/models/race-track-23mb-glb/racetrack_layout.png"
	outF, err := os.Create(outputPath)
	if err != nil {
		fmt.Println("Error creating output file:", err)
		return
	}
	defer outF.Close()

	err = png.Encode(outF, img)
	if err != nil {
		fmt.Println("Error encoding PNG:", err)
		return
	}

	fmt.Printf("Successfully generated and saved new track layout image to: %s\n", outputPath)
}
