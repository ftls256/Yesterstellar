// Draw results are fixed before the animation starts. This flow never rolls again.
export const rarityLight = stars => ({ 3: '#f3f5f6', 4: '#62b9ff', 5: '#ffd177', 6: '#ffd177' })[stars];

export class RecruitmentFlow {
  constructor({ change, finish, schedule = (callback, delay) => globalThis.setTimeout(callback, delay), cancel = timer => globalThis.clearTimeout(timer), reducedMotion = false }) {
    Object.assign(this, { change, finish, schedule, cancel, reducedMotion });
    this.timers = new Set();
    this.phase = 'idle';
  }
  start(results, { revealOnly = false } = {}) {
    this.clearTimers();
    this.results = results;
    this.highest = Math.max(...results.map(item => item.stars));
    this.index = 0;
    this.progress = 0;
    if (revealOnly) { this.phase = 'deck'; this.reveal(); }
    else this.setPhase('sealed');
  }
  setPhase(phase) { this.phase = phase; this.change(this); }
  later(callback, delay, readingTime = 0) {
    const duration = this.reducedMotion ? readingTime + Math.min((delay - readingTime) * .12, 180) : delay;
    const timer = this.schedule(() => { this.timers.delete(timer); callback(); }, duration);
    this.timers.add(timer);
  }
  clearTimers() { for (const timer of this.timers) this.cancel(timer); this.timers.clear(); }
  drag(progress) {
    if (this.phase !== 'sealed') return;
    this.progress = Math.min(1, Math.max(0, progress));
    if (this.progress >= 1) {
      this.setPhase('burst');
      this.later(() => this.setPhase('deck'), this.highest === 6 ? 1900 : 1050);
    } else this.change(this);
  }
  reveal() {
    if (this.phase !== 'deck' && this.phase !== 'revealed') return;
    if (this.phase === 'revealed') {
      if (this.index === this.results.length - 1) return this.skip();
      this.index++;
    }
    this.clearTimers();
    this.setPhase('stars');
    this.later(() => this.setPhase('silhouette'), 500);
    this.later(() => this.setPhase('revealed'), 1500);
  }
  skip() {
    if (this.phase === 'idle' || this.phase === 'done') return;
    this.clearTimers();
    this.phase = 'done';
    this.finish();
  }
}
