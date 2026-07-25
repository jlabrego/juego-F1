// src/ui/LapProgress.js
/**
 * LapProgress – simple UI component showing current lap / total laps and a progress bar.
 * The component expects a container element (the div with id="lap-progress").
 */
export class LapProgress {
    /**
     * @param {HTMLElement} containerDiv – parent element where the component will be rendered.
     */
    constructor(containerDiv) {
        this.container = containerDiv;
        // Build inner HTML structure with clean layout matching dashboard aesthetics
        this.container.innerHTML = `
            <div id="lap-counter" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px; font-weight: 600; color: #fff; font-family: sans-serif; font-size: 14px;">
                <span id="lap-num">Lap 1/10</span>
                <span id="lap-pct">0%</span>
            </div>
            <div class="progress-bg" style="background: rgba(255, 255, 255, 0.15); height: 8px; border-radius: 4px; overflow: hidden; position: relative;">
                <div id="lap-bar" class="progress-bar" style="background: linear-gradient(90deg, #00e676, #00b0ff); height: 100%; width: 0%; border-radius: 4px; transition: width 0.1s linear;"></div>
            </div>
            <div id="lap-details" style="display: flex; justify-content: space-between; font-size: 11px; margin-top: 5px; opacity: 0.85; color: #a5d6a7; font-family: monospace;">
                <span id="lap-waypoint">WP: 0/800</span>
                <span id="lap-remaining">Remaining: 1200m</span>
            </div>
        `;
        this.counterEl = this.container.querySelector('#lap-num');
        this.barEl = this.container.querySelector('#lap-bar');
        this.pctEl = this.container.querySelector('#lap-pct');
        this.wpEl = this.container.querySelector('#lap-waypoint');
        this.remEl = this.container.querySelector('#lap-remaining');
    }

    /**
     * Update the display.
     * @param {number} currentLap – current lap number (1‑based).
     * @param {number} totalLaps – total laps for the race.
     * @param {number} progress – fraction of the current lap completed (0‑1).
     * @param {number} currentWaypoint – active waypoint index.
     * @param {number} distanceRemaining – distance to the finish line.
     */
    update(currentLap, totalLaps, progress, currentWaypoint = 0, distanceRemaining = 0) {
        if (this.counterEl) {
            this.counterEl.textContent = `Lap ${currentLap}/${totalLaps}`;
        }
        
        const pct = Math.min(Math.max(progress, 0), 1) * 100;
        if (this.barEl) {
            this.barEl.style.width = `${pct}%`;
        }
        if (this.pctEl) {
            this.pctEl.textContent = `${Math.round(pct)}%`;
        }
        if (this.wpEl) {
            // Include Start/Finish labels dynamically based on position
            let label = `WP: ${currentWaypoint}/800`;
            if (currentWaypoint < 10) label = "Salida / WP 0";
            if (currentWaypoint > 790) label = "Meta / WP 800";
            this.wpEl.textContent = label;
        }
        if (this.remEl) {
            this.remEl.textContent = `Remaining: ${Math.round(distanceRemaining)}m`;
        }
    }
}
