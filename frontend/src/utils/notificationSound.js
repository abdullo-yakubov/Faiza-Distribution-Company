// Мягкий короткий сигнал через Web Audio API: звуковых файлов нет. Браузер разрешает звук только после действия
// пользователя, поэтому контекст создаётся и «размораживается» при первом клике или нажатии клавиши.
let context = null;
let unlocked = false;

function audioContext() {
  if (context) return context;
  const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctor) return null;
  try { context = new Ctor(); } catch { context = null; }
  return context;
}

export function unlockAudio() {
  if (unlocked) return;
  const ctx = audioContext();
  if (!ctx) return;
  const done = () => { unlocked = true; };
  if (ctx.state === 'running') done(); else ctx.resume?.().then(done).catch(() => {});
}

export function installAudioUnlock() {
  if (typeof window === 'undefined') return () => {};
  const handler = () => unlockAudio();
  const events = ['pointerdown', 'keydown'];
  events.forEach(name => window.addEventListener(name, handler, {passive: true}));
  return () => events.forEach(name => window.removeEventListener(name, handler));
}

// Два тихих синусоидальных тона с плавным нарастанием и затуханием.
export function playNotificationTone() {
  const ctx = audioContext();
  if (!ctx || !unlocked || ctx.state !== 'running') return false;
  const start = ctx.currentTime;
  [[659.25, 0], [880, 0.16]].forEach(([frequency, offset]) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.12, start + offset + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.32);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(start + offset); osc.stop(start + offset + 0.35);
  });
  return true;
}
