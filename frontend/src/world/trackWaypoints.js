// src/world/trackWaypoints.js
import * as THREE from 'three';

/**
 * TRACK_WAYPOINTS - Manually defined waypoint configurations for racetracks.
 * Independent of the 3D visual models.
 * Add, remove, or edit points here to configure the racing line, checkpoints, and minimap.
 */
export const TRACK_WAYPOINTS = {
    "racetrack": [
        new THREE.Vector3(127.634, 11.0, 169.031), // Waypoint 0: Under bottom-right starting lights gantry
        new THREE.Vector3(100, 11.0, 150),
        new THREE.Vector3(0, 11.0, 150),
        new THREE.Vector3(-100, 11.0, 150),
        new THREE.Vector3(-200, 11.0, 100),
        new THREE.Vector3(-250, 11.0, 0),
        new THREE.Vector3(-200, 11.0, -100),
        new THREE.Vector3(-100, 11.0, -150),
        new THREE.Vector3(0, 11.0, -150),
        new THREE.Vector3(58.0, 11.0, -30.58),
        new THREE.Vector3(200, 11.0, -100),
        new THREE.Vector3(250, 11.0, 0),
        new THREE.Vector3(200, 11.0, 100)
    ]
};

export const TRACK_CONFIGS = {
    "racetrack": {
        // Positioned 12.5m before the starting lights gantry (127.634, 11.0, 169.031) on the main straight,
        // centered exactly in the lane on the asphalt, facing forward along the straight (towards negative X)
        spawnPosition: { x: 140.134, y: 11.0, z: 169.031 },
        spawnRotationY: -1.5708
    }
};
