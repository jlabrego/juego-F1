// src/trackmap/TrackMap.js
/**
 * TrackMap – renders a 2D minimap of the circuit.
 * Uses a <canvas> inside the container element.
 * The map shows the full track outline (white line), a green start/finish marker,
 * and a red car marker that moves according to the car's progress along the track.
 *
 * Requirements (from user):
 * - Size 180x180 px with semi‑transparent dark background (opacity 0.75).
 * - Placed top‑right, does not obscure the central 3D view.
 */
export class TrackMap {
    /**
     * @param {HTMLElement} containerDiv – parent element where the map will be appended.
     * @param {THREE.CatmullRomCurve3} trackCurve – the spline representing the circuit.
     */
    constructor(containerDiv, trackCurve) {
        this.container = containerDiv;
        this.curve = trackCurve;
        
        // Canvas setup
        this.canvas = document.createElement('canvas');
        this.canvas.width = 180;
        this.canvas.height = 180;
        this.ctx = this.canvas.getContext('2d');
        this.container.appendChild(this.canvas);
        
        // Background track image
        this.trackImage = new Image();
        this.imageLoaded = false;
        this.trackImage.onload = () => {
            this.imageLoaded = true;
            this.redraw();
        };
        // Load default racetrack layout image
        this.trackImage.src = 'assets/models/race-track-23mb-glb/racetrack_layout.png';

        this.lastCarPos = null;

        // Pre‑compute scale & offsets based on curve bounds
        this._samplePoints();
    }

    // Update track image dynamically when switching tracks
    updateTrackImage(src) {
        this.imageLoaded = false;
        this.trackImage.src = src;
    }

    // Sample the curve to calculate the bounding box automatically.
    _samplePoints() {
        if (!this.curve || !this.curve.points || this.curve.points.length === 0) return;
        
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        this.curve.points.forEach(p => {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
        });

        // Determine scale to fit canvas with margin (preserving aspect ratio)
        // Reduced margin to expand track visual scale inside the minimap container
        const margin = 6 * (this.canvas.width / 256);
        const worldWidth = maxX - minX;
        const worldHeight = maxZ - minZ;

        const scaleX = (this.canvas.width - margin * 2) / (worldWidth > 0 ? worldWidth : 1);
        const scaleZ = (this.canvas.height - margin * 2) / (worldHeight > 0 ? worldHeight : 1);
        this.scale = Math.min(scaleX, scaleZ);

        // Center offsets
        this.offsetX = margin - minX * this.scale + (this.canvas.width - worldWidth * this.scale) / 2;
        this.offsetZ = margin - minZ * this.scale + (this.canvas.height - worldHeight * this.scale) / 2;

        // Store start/finish point (first point of the curve)
        const firstPoint = this.curve.points[0];
        this.startPoint = this._project({ x: firstPoint.x, z: firstPoint.z });
    }

    // Convert world XZ to canvas coordinates
    _project({ x, z }) {
        return {
            cx: x * this.scale + this.offsetX,
            cy: z * this.scale + this.offsetZ // canvas Y grows downwards, using Z as Y
        };
    }

    // Redraw the whole map
    _drawMap(carWorldPos, carRotationY) {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // 1. Draw track layout image as background
        if (this.imageLoaded) {
            ctx.drawImage(this.trackImage, 0, 0, this.canvas.width, this.canvas.height);
        } else {
            // Draw a placeholder circle outline if loading/missing
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(this.canvas.width/2, this.canvas.height/2, 70, 0, Math.PI*2);
            ctx.stroke();
        }

        // 2. Draw start/finish marker – green circle
        if (this.startPoint) {
            const { cx: sx, cy: sy } = this.startPoint;
            ctx.fillStyle = '#00ff00';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, sy, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        // 3. Draw car marker – red triangular arrow indicating heading direction
        if (carWorldPos) {
            const { cx: px, cy: py } = this._project({ x: carWorldPos.x, z: carWorldPos.z });
            
            ctx.save();
            ctx.translate(px, py);
            
            // In Three.js, rotation.y is clockwise around Y (when looking from top).
            // A car facing -Z has rotation.y = 0.
            // On our 2D canvas, the direction "forward" (-Z in world) is pointing "up" (-Y in canvas).
            // So if rotation.y is 0, the arrow should point UP.
            // In 2D canvas, 0 radians points RIGHT (+X). So we rotate by:
            // rotation.y - Math.PI / 2
            const canvasAngle = (carRotationY !== undefined) ? (carRotationY - Math.PI / 2) : -Math.PI / 2;
            ctx.rotate(canvasAngle);
            
            // Draw a stylish red arrow/triangle
            ctx.fillStyle = '#ff0000';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            
            ctx.beginPath();
            ctx.moveTo(8, 0);       // Tip pointing right (facing direction)
            ctx.lineTo(-6, -5);     // Back left
            ctx.lineTo(-3, 0);      // Inner center back indent
            ctx.lineTo(-6, 5);      // Back right
            ctx.closePath();
            
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }

    redraw() {
        this._drawMap(this.lastCarPos, this.lastCarRotY);
    }

    update(carWorldPos, lapInfo, carRotationY) {
        this.lastCarPos = carWorldPos;
        this.lastCarRotY = carRotationY;
        this._drawMap(carWorldPos, carRotationY);
    }

    updateCurve(newCurve) {
        this.curve = newCurve;
        this._samplePoints();
        this.redraw();
    }
}
