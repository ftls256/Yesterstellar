let audioContext;
export function playTone(highest, enabled = true) {
  if (!enabled) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();
    const notes = highest === 6 ? [261.63,329.63,392,523.25,659.25] : [261.63,329.63,392];
    notes.forEach((frequency,i) => {
      const osc = audioContext.createOscillator(); const gain = audioContext.createGain();
      osc.type = 'sine'; osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0,audioContext.currentTime + i * .12);
      gain.gain.linearRampToValueAtTime(.08,audioContext.currentTime + i * .12 + .02);
      gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime + i * .12 + .7);
      osc.connect(gain); gain.connect(audioContext.destination);
      osc.start(audioContext.currentTime + i * .12); osc.stop(audioContext.currentTime + i * .12 + .8);
    });
  } catch {}
}
