const fs = require('fs');
const path = require('path');

const glbPath = path.join(__dirname, 'shanghai-international-circuit-2018-layout', 'source', 'shanghai_compressed.glb');
console.log('Reading GLB:', glbPath);

const fd = fs.openSync(glbPath, 'r');
const header = Buffer.alloc(12);
fs.readSync(fd, header, 0, 12, 0);

const magic = header.toString('utf8', 0, 4);
const version = header.readUInt32LE(4);
const length = header.readUInt32LE(8);
console.log(`GLB Magic: ${magic}, Version: ${version}, Length: ${length}`);

if (magic !== 'glTF') {
    console.error('Invalid GLB file');
    process.exit(1);
}

const chunkHeader = Buffer.alloc(8);
fs.readSync(fd, chunkHeader, 0, 8, 12);
const chunkLength = chunkHeader.readUInt32LE(0);
const chunkType = chunkHeader.toString('utf8', 4, 8);
console.log(`First Chunk Length: ${chunkLength}, Type: ${chunkType}`);

if (chunkType !== 'JSON') {
    console.error('First chunk is not JSON');
    process.exit(1);
}

const jsonBuffer = Buffer.alloc(chunkLength);
fs.readSync(fd, jsonBuffer, 0, chunkLength, 20);
fs.closeSync(fd);

const gltf = JSON.parse(jsonBuffer.toString('utf8'));
console.log('Parsed GLTF JSON metadata successfully');

const nodeNames = gltf.nodes ? gltf.nodes.map(n => n.name).filter(Boolean) : [];
const meshNames = gltf.meshes ? gltf.meshes.map(m => m.name).filter(Boolean) : [];

console.log(`Total nodes: ${nodeNames.length}, Total meshes: ${meshNames.length}`);

// Write names to inspect
const reportPath = path.join(__dirname, 'glb_report.txt');
fs.writeFileSync(reportPath, JSON.stringify({
    nodeNames: nodeNames.slice(0, 300),
    meshNames: meshNames.slice(0, 300)
}, null, 2));
console.log('Wrote GLB node report to:', reportPath);
