// Recognises the address of a posted video. Only a few well-known video websites are
// accepted, and each address is rewritten into one plain form, so nothing else can be stored.

export function parseVideoLink(text) {
  if (typeof text !== 'string' || text.length > 300) return null;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.|web\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const clean = (s) => (typeof s === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(s) ? s : null);

  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let id = null;
    if (host === 'youtu.be') id = parts[0];
    else if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (['shorts', 'embed', 'live'].includes(parts[0])) id = parts[1];
    id = clean(id);
    if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
    return { platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` };
  }
  if (host === 'facebook.com' || host === 'fb.watch') {
    if (host === 'fb.watch') {
      const id = clean(parts[0]);
      return id ? { platform: 'facebook', videoId: id, url: `https://fb.watch/${id}/`, short: true } : null;
    }
    if (parts[0] === 'share') {
      // what Facebook's "Share" button gives: /share/r/<code>, /share/v/<code> or /share/<code>
      const kind = ['r', 'v'].includes(parts[1]) && parts[2] ? `${parts[1]}/` : '';
      const code = kind ? parts[2] : parts[1];
      if (!code || !/^[A-Za-z0-9_-]{6,40}$/.test(code)) return null;
      return { platform: 'facebook', videoId: code, url: `https://www.facebook.com/share/${kind}${code}/`, short: true };
    }
    let id = null;
    if (parts[0] === 'reel') id = parts[1];
    else if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (parts[1] === 'videos') id = parts[3] || parts[2]; // the video's title may stand before its number
    id = clean(id);
    if (!id || !/^\d{5,30}$/.test(id)) return null;
    return { platform: 'facebook', videoId: id, url: `https://www.facebook.com/reel/${id}` };
  }
  if (host === 'tiktok.com') {
    const user = typeof parts[0] === 'string' && /^@[A-Za-z0-9_.]{1,40}$/.test(parts[0]) ? parts[0] : null;
    const id = clean(parts[2]);
    if (!user || parts[1] !== 'video' || !id || !/^\d{5,30}$/.test(id)) return null;
    return { platform: 'tiktok', videoId: id, url: `https://www.tiktok.com/${user}/video/${id}` };
  }
  if (host === 'x.com' || host === 'twitter.com') {
    const user = typeof parts[0] === 'string' && /^[A-Za-z0-9_]{1,20}$/.test(parts[0]) ? parts[0] : null;
    if (!user || parts[1] !== 'status' || !/^\d{5,30}$/.test(parts[2] || '')) return null;
    return { platform: 'x', videoId: parts[2], url: `https://x.com/${user}/status/${parts[2]}` };
  }
  if (host === 'instagram.com') {
    const id = clean(parts[1]);
    if (!['reel', 'reels', 'p'].includes(parts[0]) || !id) return null;
    return { platform: 'instagram', videoId: id, url: `https://www.instagram.com/reel/${id}/` };
  }
  return null;
}

// A short Facebook address does not contain the number of the video, which the player needs.
// This asks Facebook where the short address leads. It only ever contacts Facebook, over
// https, and gives up quickly. When Facebook does not say, the short address itself is
// returned: it still works as a link, but cannot be played on the page.
export async function resolveVideoLink(text, { fetcher = fetch, timeoutMs = 5000 } = {}) {
  const link = parseVideoLink(text);
  if (!link || !link.short) return link;
  const signal = AbortSignal.timeout(timeoutMs);
  let at = link.url;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const answer = await fetcher(at, { redirect: 'manual', signal, headers: { accept: 'text/html' } });
      await answer.body?.cancel();
      const to = answer.headers.get('location');
      if (!to || answer.status < 300 || answer.status >= 400) break;
      let next = new URL(to, at);
      // Facebook may ask to log in first; the address it would go on to is in "next"
      if (/^\/login/.test(next.pathname) && next.searchParams.get('next')) next = new URL(next.searchParams.get('next'), at);
      if (next.protocol !== 'https:' || !/^((www|m|web)\.)?facebook\.com$/.test(next.hostname)) break;
      const found = parseVideoLink(next.href);
      if (found && !found.short) return found;
      at = next.href;
    }
  } catch { /* no answer: keep the short address */ }
  return link;
}

// Can this stored video be played on a page of this website?
export function embedAddress({ platform, video_id: id }) {
  if (platform === 'youtube') return `https://www.youtube-nocookie.com/embed/${id}`;
  if (platform === 'facebook' && /^\d{5,30}$/.test(id)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(`https://www.facebook.com/reel/${id}`)}&show_text=false`;
  return null;
}

export const PLATFORM_NAMES = { youtube: 'YouTube', facebook: 'Facebook', tiktok: 'TikTok', instagram: 'Instagram' };
