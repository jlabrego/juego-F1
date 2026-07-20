// src/world/trackWaypoints.js
import * as THREE from 'three';

/**
 * TRACK_WAYPOINTS - Manually defined waypoint configurations for racetracks.
 * Independent of the 3D visual models.
 * Add, remove, or edit points here to configure the racing line, checkpoints, and minimap.
 */
export const TRACK_WAYPOINTS = {
    "racetrack": [
        new THREE.Vector3(53.25, 0, -28.55),  // Waypoint 0: Coincides with visual start/finish line
        new THREE.Vector3(0, 0, -150),        // Waypoint 1
        new THREE.Vector3(-100, 0, -150),     // Waypoint 2
        new THREE.Vector3(-200, 0, -100),     // Waypoint 3
        new THREE.Vector3(-250, 0, 0),        // Waypoint 4
        new THREE.Vector3(-200, 0, 100),      // Waypoint 5
        new THREE.Vector3(-100, 0, 150),      // Waypoint 6
        new THREE.Vector3(0, 0, 150),         // Waypoint 7
        new THREE.Vector3(100, 0, 150),        // Waypoint 8
        new THREE.Vector3(200, 0, 100),       // Waypoint 9
        new THREE.Vector3(250, 0, 0),         // Waypoint 10
        new THREE.Vector3(200, 0, -100)       // Waypoint 11
    ]
};

export const TRACK_CONFIGS = {
    "racetrack": {
        // Positioned 35m before the starting lights (71.087, 21.645, -30.584) on the main straight,
        // centered in the lane on the asphalt, facing forward along the straight
        spawnPosition: { x: 49.0, y: 3.49, z: -63.29 },
        spawnRotationY: 0.1218
    }
};
