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
        // Build inner HTML structure
        this.container.innerHTML = `
            <div id="lap-counter">Lap 1/10</div>
            <div class="progress-bg"><div id="lap-bar" class="progress-bar"></div></div>
        `;
        this.counterEl = this.container.querySelector('#lap-counter');
        this.barEl = this.container.querySelector('#lap-bar');
    }

    /**
     * Update the display.
     * @param {number} currentLap – current lap number (1‑based).
     * @param {number} totalLaps – total laps for the race.
     * @param {number} progress – fraction of the current lap completed (0‑1).
     */
    update(currentLap, totalLaps, progress) {
        this.counterEl.textContent = `Lap ${currentLap}/${totalLaps}`;
        const pct = Math.min(Math.max(progress, 0), 1) * 100;
        this.barEl.style.width = `${pct}%`;
    }
}
