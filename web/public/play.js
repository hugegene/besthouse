// Plays one home's cartoon live in the page. The player (simulation/player/main.js) can draw any
// frame from its number; this file keeps time, plays the sound and shows the buttons.

const play = document.getElementById('play');
const sound = document.getElementById('sound');
const status = document.getElementById('status');

// ---- filling the screen. The page around this frame is on the same website, so it can be asked to
// let the frame cover its whole window; that is for iPhones, which have no full screen for pages.
const full = document.getElementById('full');
const outside = window.parent.document.documentElement;
const sideways = window.parent.matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
let playing = false, byTurning = false;
const filling = () => !!document.fullscreenElement || outside.classList.contains('filling');
function showFull() {
  document.documentElement.classList.toggle('full', filling());
  full.textContent = filling() ? '✕ Close' : 'Full screen';
}
function fill(on) {
  outside.classList.toggle('filling', on);
  if (!on) byTurning = false;
  showFull();
}
// A phone turned sideways while the cartoon plays shows it as large as it can; turned back, the page returns.
function turned() {
  if (sideways.matches && playing && !filling()) { fill(true); byTurning = true; } else if (!sideways.matches && byTurning) fill(false);
}
sideways.addEventListener('change', turned);
document.addEventListener('fullscreenchange', showFull);
full.addEventListener('click', async () => {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (filling()) return fill(false);
  try {
    await document.documentElement.requestFullscreen();
    screen.orientation?.lock?.('landscape').catch(() => {}); // Android turns the picture by itself; computers refuse
  } catch { fill(true); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && outside.classList.contains('filling')) fill(false); });

await new Promise((resolve) => {
  const wait = () => (window.playerReady || window.playerError ? resolve() : setTimeout(wait, 50));
  wait();
});

if (window.playerError) {
  status.textContent = 'This replay could not be shown on this device.';
  console.error(window.playerError);
} else {
  const total = window.totalFrames, seconds = window.totalSeconds, fps = total / seconds;
  const pause = document.getElementById('pause');
  const seek = document.getElementById('seek');
  const time = document.getElementById('time');
  let audio = null, gain = null, track = null, source = null, muted = false;
  let startedAt = 0, running = false, last = -1;
  let place = 0; // seconds into the replay, while it stands still
  let turn = 0; // counts starts and stops, so that a start still waiting for the sound can be called off
  let resume = false, dragging = false;

  const clock = () => (audio && !muted ? audio.currentTime - startedAt : (performance.now() - startedAt) / 1000);
  const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const nameOf = (id) => id.replaceAll('_', ' ');

  function showPlace(at) {
    if (!dragging) seek.value = at;
    time.textContent = `${minutes(at)} / ${minutes(seconds)}`;
    const now = window.beatStarts.findLast((b) => b.at <= at);
    seek.setAttribute('aria-valuetext', `${minutes(at)}${now ? `, ${nameOf(now.id)}` : ''}`);
  }
  function showButtons() {
    pause.textContent = playing ? '❚❚' : '▶';
    pause.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  function draw(at) {
    const n = Math.max(0, Math.min(total - 1, Math.floor(at * fps)));
    if (n !== last) { window.drawFrame(n); last = n; }
  }

  // A still picture while waiting: the title over the home's worst moment.
  window.drawFrame(Math.round(fps * 0.6));
  status.textContent = '';
  play.hidden = false;
  seek.max = seconds;
  for (const b of window.beatStarts) {
    const mark = document.createElement('i');
    mark.style.left = `${(b.at / seconds) * 100}%`;
    document.getElementById('marks').append(mark);
  }
  showPlace(0);
  seek.disabled = pause.disabled = false;

  function silence() {
    if (source) { try { source.stop(); } catch { /* already ended */ } }
    source = null;
  }
  function stop() {
    if (running) place = Math.max(0, Math.min(seconds, clock()));
    turn += 1;
    running = playing = false;
    silence();
    showButtons();
  }

  function frame(mine) {
    if (!running || mine !== turn) return;
    const at = clock();
    if (at >= seconds) {
      stop();
      place = 0; // the next start is from the beginning
      draw(seconds);
      showPlace(seconds);
      play.textContent = '↻ Replay';
      play.hidden = false;
      return;
    }
    if (at >= 0) { draw(at); showPlace(at); }
    requestAnimationFrame(() => frame(mine));
  }

  async function start() {
    stop();
    const mine = turn;
    play.hidden = true;
    playing = true;
    showButtons();
    if (!muted) {
      try {
        if (!audio) {
          const context = new (window.AudioContext || window.webkitAudioContext)();
          audio = context;
          gain = audio.createGain();
          gain.connect(audio.destination);
        }
        if (audio.state === 'suspended') await audio.resume();
        if (!track) {
          const { mixTrack, SAMPLE_RATE } = await import('/simulation/sound/synth.js');
          if (!track) {
            const samples = mixTrack(window.soundEvents, seconds);
            track = audio.createBuffer(1, samples.length, SAMPLE_RATE);
            track.copyToChannel(samples, 0);
          }
        }
        if (mine !== turn) return; // paused or moved while the sound was being made
        source = audio.createBufferSource();
        source.buffer = track;
        source.connect(gain);
        const begin = audio.currentTime + 0.05;
        source.start(begin, place);
        startedAt = begin - place;
      } catch (err) {
        if (mine !== turn) return;
        console.warn('no sound:', err);
        muted = true;
        audio = null;
        sound.hidden = true;
      }
    }
    if (muted || !audio) startedAt = performance.now() - place * 1000;
    running = true;
    turned();
    requestAnimationFrame(() => frame(mine));
  }
  // all of it in the window
  const intoView = () => { if (!filling()) window.frameElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };

  play.addEventListener('click', () => { start(); intoView(); });
  pause.addEventListener('click', () => (playing ? stop() : start()));

  // ---- the slider: the picture follows it, and the replay goes on from where it is let go.
  // Only a replay that was paused stays paused.
  let touched = false;
  seek.addEventListener('input', () => {
    if (!dragging) {
      resume = playing || !play.hidden;
      dragging = true;
      stop();
      play.hidden = true;
    }
    touched = true;
    place = Math.min(Number(seek.value), seconds - 0.1);
    draw(place);
    showPlace(place);
  });
  seek.addEventListener('keydown', (e) => { // the arrow keys jump two seconds
    const by = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2 }[e.key];
    if (!by) return;
    e.preventDefault();
    seek.value = Number(seek.value) + by;
    seek.dispatchEvent(new Event('input'));
    seek.dispatchEvent(new Event('change'));
  });
  seek.addEventListener('change', () => {
    dragging = false;
    if (touched && resume) start();
    touched = false;
  });

  sound.addEventListener('click', () => {
    const wasPlaying = playing;
    stop();
    muted = !muted;
    sound.textContent = muted ? 'Sound off' : 'Sound on';
    sound.setAttribute('aria-pressed', String(!muted));
    if (wasPlaying) start();
  });
}
