/** Campanita suave generada con WebAudio (sin archivos externos). */
export function playChime(): void {
  try {
    const ctx = new AudioContext()
    const notes = [659.25, 783.99, 1046.5] // E5 G5 C6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t = ctx.currentTime + i * 0.22
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.25, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 1.3)
    })
    setTimeout(() => ctx.close(), 2500)
  } catch {
    /* sin audio disponible */
  }
}
