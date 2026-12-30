// How long the parts of the video last, and how the camera and walls are set. The video
// script and the website's live replay both use these, so that they show the same thing.

// The two shapes a video file can have, in pixels: [width, height].
export const VIDEO_SHAPES = {
  horizontal: [1920, 1080], // YouTube, Facebook posts, a television
  vertical: [1080, 1920], // YouTube Shorts, Reels, TikTok
};

export const VIDEO_DEFAULTS = {
  fps: 30,
  introSeconds: 2.5, // the opening words over the whole home seen from above
  hook: false, // true: open on a replay of the home's worst moment instead
  beatSeconds: 3.3, // each scenario; ten of them make a video of 40 seconds, the fourteen of a furnished 3D model one of 53
  outroSeconds: 4.5, // the score card
  elevation: 70, // how steeply the camera looks down, in degrees (90 = straight down)
};

// The length of the whole video for a number of animated scenarios, in seconds.
export function videoSeconds(scenarios, settings = VIDEO_DEFAULTS) {
  return settings.introSeconds + scenarios * settings.beatSeconds + settings.outroSeconds;
}
