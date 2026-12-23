// Plays one home's cartoon live in the page. The player (simulation/player/main.js) can draw any
// frame from its number; this file keeps time, plays the sound and shows the buttons.

const play = document.getElementById('play');
const sound = document.getElementById('sound');
const status = document.getElementById('status');

await new Promise((resolve) => {
  const wait = () => (window.playerReady || window.playerError ? resolve() : setTimeout(wait, 50));
  wait();
});

if (window.playerError) {
  status.textContent = 'This replay could not be shown on this device.';
  console.error(window.playerError);
} else {
  const total = window.totalFrames, seconds = window.totalSeconds, fps = total / seconds;
  let audio = null, gain = null, track = null, source = null, muted = false;
  let startedAt = 0, running = false, last = -1;

  // A still picture while waiting: the title over the home's worst moment.
  window.drawFrame(Math.round(fps * 0.6));
  status.textContent = '';
  play.hidden = false;

  const clock = () => (audio && !muted ? audio.currentTime - startedAt : (performance.now() - startedAt) / 1000);

  function frame() {
    if (!running) return;
    const n = Math.floor(clock() * fps);
    if (n >= total) {
      running = false;
      window.drawFrame(total - 1);
      play.textContent = '↻ Replay';
      play.hidden = false;
      return;
    }
    if (n !== last && n >= 0) { window.drawFrame(n); last = n; }
    requestAnimationFrame(frame);
  }

  async function start() {
    play.hidden = true;
    sound.hidden = false;
    last = -1;
    if (!muted) {
      try {
        if (!audio) {
          audio = new (window.AudioContext || window.webkitAudioContext)();
          gain = audio.createGain();
          gain.connect(audio.destination);
          const { mixTrack, SAMPLE_RATE } = await import('/simulation/sound/synth.js');
          const samples = mixTrack(window.soundEvents, seconds);
          track = audio.createBuffer(1, samples.length, SAMPLE_RATE);
          track.copyToChannel(samples, 0);
        }
        if (audio.state === 'suspended') await audio.resume();
        if (source) { try { source.stop(); } catch { /* already ended */ } }
        source = audio.createBufferSource();
        source.buffer = track;
        source.connect(gain);
        startedAt = audio.currentTime + 0.05;
        source.start(startedAt);
      } catch (err) {
        console.warn('no sound:', err);
        muted = true;
        audio = null;
        sound.hidden = true;
      }
    }
    if (muted || !audio) startedAt = performance.now();
    running = true;
    requestAnimationFrame(frame);
  }

  play.addEventListener('click', start);
  sound.addEventListener('click', () => {
    // Sound can be switched off while playing; the picture keeps its own time from then on.
    const now = clock();
    muted = !muted;
    sound.textContent = muted ? 'Sound off' : 'Sound on';
    sound.setAttribute('aria-pressed', String(!muted));
    if (gain) gain.gain.value = muted ? 0 : 1;
    startedAt = muted || !audio ? performance.now() - now * 1000 : audio.currentTime - now;
  });
}
