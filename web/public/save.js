// Makes a video file of one home's cartoon in the visitor's own browser: the player draws every
// frame, the browser's video encoder packs them, and nothing is sent to the website.

const page = document.querySelector('.save');
const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };

class Unable extends Error {} // a reason the visitor can understand

async function makeVideo(shape) {
  const lib = await import('mediabunny');
  const [width, height] = shape === 'vertical' ? [1080, 1920] : [1920, 1080];
  const bitrate = 8_000_000;
  if (!window.VideoEncoder || !(await lib.canEncodeVideo('avc', { width, height, bitrate }))) {
    throw new Unable('This browser cannot make the video file. Please try the current Google Chrome, Microsoft Edge or Safari, or share the link of the page instead.');
  }
  // Every website takes AAC sound. A browser without its own AAC encoder gets one from us.
  if (!(await lib.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 }))) {
    const { registerAacEncoder } = await import('/node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.mjs');
    registerAacEncoder();
  }

  document.documentElement.dataset.source = `/api/play/${page.dataset.code}?shape=${shape}`;
  await import('/simulation/player/main.js');
  if (window.playerError) { console.error(window.playerError); throw new Unable('The cartoon could not be drawn on this device.'); }

  const output = new lib.Output({ format: new lib.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new lib.BufferTarget() });
  const pictures = new lib.CanvasSource($('frame'), { codec: 'avc', bitrate, keyFrameInterval: 2 });
  const sound = new lib.AudioBufferSource({ codec: 'aac', bitrate: 160_000 });
  const total = window.totalFrames, seconds = window.totalSeconds, fps = Math.round(total / seconds);
  output.addVideoTrack(pictures, { frameRate: fps });
  output.addAudioTrack(sound);
  await output.start();

  // The sound, as two equal channels at the rate video websites expect.
  const { mixTrack, SAMPLE_RATE } = await import('/simulation/sound/synth.js');
  const samples = mixTrack(window.soundEvents, seconds);
  const room = new OfflineAudioContext(2, Math.round(seconds * 48000), 48000);
  const one = room.createBuffer(1, samples.length, SAMPLE_RATE);
  one.copyToChannel(samples, 0);
  const player = room.createBufferSource();
  player.buffer = one;
  player.connect(room.destination);
  player.start();
  await sound.add(await room.startRendering());
  sound.close();

  const started = performance.now();
  for (let n = 0; n < total; n++) {
    window.drawFrame(n);
    await pictures.add(n / fps, 1 / fps); // waits when the encoder falls behind
    if (n % 10 === 9) {
      $('bar').value = n / total;
      const left = ((performance.now() - started) / (n + 1)) * (total - n - 1) / 1000;
      say(`Drawing: ${Math.round((n / total) * 100)} %${n > 60 ? `, about ${Math.max(1, Math.round(left))} seconds left` : ''}`);
      await new Promise((resolve) => setTimeout(resolve)); // lets the page show the progress
    }
  }
  say('Finishing the file…');
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}

async function start(shape) {
  $('choose').hidden = true;
  $('working').hidden = false;
  try {
    const blob = await makeVideo(shape);
    const name = `besthouse-${page.dataset.code}-${shape}.mp4`;
    const address = URL.createObjectURL(blob);
    $('result').src = address;
    $('download').href = address;
    $('download').download = name;
    $('download').textContent = `Download (${Math.round(blob.size / 1e6)} MB)`;
    // On most phones the file can go straight to an installed app.
    const file = new File([blob], name, { type: 'video/mp4' });
    if (navigator.canShare?.({ files: [file] })) {
      $('send').hidden = false;
      $('send').addEventListener('click', () => navigator.share({ files: [file], title: page.dataset.name, text: `${page.dataset.name} on BestHouse: ${page.dataset.page}` }).catch(() => {}));
    }
    $('working').hidden = true;
    $('done').hidden = false;
  } catch (err) {
    console.error(err);
    $('bar').hidden = true;
    say(err instanceof Unable ? err.message : 'The video could not be made on this device. Please try another browser, or share the link of the page instead.');
  }
}

for (const button of document.querySelectorAll('[data-shape]')) button.addEventListener('click', () => start(button.dataset.shape));
