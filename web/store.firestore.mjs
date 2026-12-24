// The same storage as store.mjs, kept in Google Firestore instead of a file. Meant for hosts
// that wipe their disk whenever they stop, such as Google Cloud Run.
//
//   homes/<code>     one home: its facts, layout, current score and video links in one document
//   layouts/<hash>   which home has this layout, so that the same layout cannot be added twice
//
// Firestore charges for every document read, so pages just read are remembered for a minute
// in the memory of this server, and forgotten at once when this server changes something.
// The indexes the leaderboard needs are listed in firestore.indexes.json.

import { Firestore, AggregateField } from '@google-cloud/firestore';

const bedroomGroup = (n) => (n >= 4 ? '4+' : String(n));

export function openFirestore({ projectId, prefix = '', cacheMs = 60_000, now: clock = Date.now } = {}) {
  const db = new Firestore({ ...(projectId ? { projectId } : {}), ignoreUndefinedProperties: true });
  const homes = db.collection(`${prefix}homes`), layouts = db.collection(`${prefix}layouts`);
  const now = () => new Date().toISOString();

  // ---- what was read lately
  const seen = new Map();
  const remember = async (key, read) => {
    const held = seen.get(key);
    if (held && clock() - held.at < cacheMs) return held.value;
    const value = await read();
    if (value !== null && cacheMs > 0) {
      if (seen.size > 500) seen.delete(seen.keys().next().value);
      seen.set(key, { at: clock(), value });
    }
    return value;
  };
  const forget = () => seen.clear();

  const read = (code) => remember(`home:${code}`, async () => (await homes.doc(code).get()).data() ?? null);
  const change = async (code, edit) => {
    const changed = await db.runTransaction(async (t) => {
      const ref = homes.doc(code), home = (await t.get(ref)).data();
      if (!home) return 0;
      const fields = edit(home);
      if (!fields) return 0;
      const next = { ...home, ...fields };
      t.update(ref, { ...fields, public: next.listed && !next.hidden });
      return 1;
    });
    forget();
    return changed;
  };
  const scoreFields = (result) => ({ rules_version: result.rulesVersion, total: result.total, max_total: result.maxTotal, result_json: JSON.stringify(result), scored_at: now() });

  // The public homes under these rules, narrowed by the leaderboard's filters.
  const shown = (rulesVersion, { bedrooms, kind, origin } = {}) => {
    let q = homes.where('public', '==', true).where('rules_version', '==', rulesVersion);
    if (bedrooms !== undefined && bedrooms !== null && bedrooms !== '') q = q.where('bedroom_group', '==', String(bedrooms));
    if (kind) q = q.where('kind', '==', kind);
    if (origin) q = q.where('origin', '==', origin);
    return q;
  };
  const inOrder = (q, worstFirst = false) => q.orderBy('total', worstFirst ? 'asc' : 'desc').orderBy('created_at', 'asc');
  const howMany = async (q) => (await q.count().get()).data().count;
  const rowOf = (h) => ({ ...h, listed: h.listed ? 1 : 0, hidden: h.hidden ? 1 : 0, house: JSON.parse(h.house_json) });
  const counts = (rulesVersion) => remember(`counts:${rulesVersion}`, async () => {
    const all = (await inOrder(shown(rulesVersion)).aggregate({ homes: AggregateField.count(), average: AggregateField.average('total') }).get()).data();
    return { homes: all.homes, average: Math.round(all.average ?? 0) };
  });

  return {
    close: () => db.terminate(),

    // Adds a home with its score, all or nothing. False when the layout is already there.
    async addHouse(row, result) {
      const added = await db.runTransaction(async (t) => {
        const home = homes.doc(row.code), layout = layouts.doc(row.layoutHash);
        if ((await t.get(layout)).exists) return false;
        t.create(layout, { code: row.code });
        t.create(home, {
          code: row.code, created_at: now(), layout_hash: row.layoutHash, house_json: JSON.stringify(row.house), name: row.house.name,
          kind: row.kind, origin: row.origin, bedrooms: row.bedrooms, bedroom_group: bedroomGroup(row.bedrooms), area: row.area,
          listed: !!row.listed, hidden: false, public: !!row.listed, edit_key_hash: row.editKeyHash, videos: [], ...scoreFields(result),
        });
        return true;
      });
      forget();
      return added;
    },
    // Replaces the score. The total under older rules is kept in "past_totals".
    saveScore: (code, result) => change(code, (h) => ({
      ...scoreFields(result),
      ...(h.rules_version !== result.rulesVersion ? { past_totals: { ...h.past_totals, [h.rules_version]: h.total } } : {}),
    })),
    codeExists: async (code) => (await homes.doc(code).get()).exists,
    findByHash: async (hash) => (await layouts.doc(hash).get()).data()?.code ?? null,

    async getHouse(code, rulesVersion) {
      const h = await read(code);
      if (!h) return null;
      return { ...rowOf(h), result: h.rules_version === rulesVersion ? JSON.parse(h.result_json) : null };
    },
    async rankOf(code, rulesVersion) {
      const me = await read(code);
      if (!me || !me.public || me.rules_version !== rulesVersion) return null;
      return remember(`rank:${code}`, async () => {
        const [better, earlier, all] = await Promise.all([
          howMany(inOrder(shown(rulesVersion).where('total', '>', me.total))),
          howMany(shown(rulesVersion).where('total', '==', me.total).where('created_at', '<', me.created_at).orderBy('created_at', 'asc')),
          counts(rulesVersion),
        ]);
        return { rank: better + earlier + 1, of: Math.max(all.homes, better + earlier + 1) };
      });
    },
    leaderboard({ rulesVersion, bedrooms, kind, origin, worstFirst = false, limit = 50, offset = 0 }) {
      return remember(`board:${JSON.stringify([rulesVersion, bedrooms || '', kind || '', origin || '', worstFirst, limit, offset])}`, async () => {
        const q = inOrder(shown(rulesVersion, { bedrooms, kind, origin }), worstFirst);
        const total = await howMany(q);
        if (offset >= total) return { total, rows: [] }; // skipped homes are charged for too, so do not even ask
        const found = await q.offset(offset).limit(limit).get();
        return {
          total,
          rows: found.docs.map((d, i) => { const h = d.data(); return { ...rowOf(h), videos: h.videos.length, place: offset + i + 1, result: JSON.parse(h.result_json) }; }),
        };
      });
    },
    counts,

    listVideos: async (code) => (await read(code))?.videos ?? [],
    addVideo: (code, v) => change(code, (h) => (h.videos.some((x) => x.url === v.url) ? null : { videos: [...h.videos, { platform: v.platform, video_id: v.videoId, url: v.url, added_at: now() }] })),
    removeVideo: (code, url) => change(code, (h) => (h.videos.some((x) => x.url === url) ? { videos: h.videos.filter((x) => x.url !== url) } : null)),

    setListed: (code, listed) => change(code, () => ({ listed: !!listed })),
    setHidden: (code, hidden) => change(code, () => ({ hidden: !!hidden })),
    async deleteHouse(code) {
      const gone = await db.runTransaction(async (t) => {
        const home = (await t.get(homes.doc(code))).data();
        if (!home) return 0;
        t.delete(homes.doc(code));
        t.delete(layouts.doc(home.layout_hash));
        return 1;
      });
      forget();
      return gone;
    },

    // Homes whose score is from one of these older rules.
    outdated: async (rulesVersion, older) => (await homes.where('rules_version', 'in', older.slice(-30)).get()).docs.map((d) => ({ code: d.id, house: JSON.parse(d.data().house_json) })),

    // For the keeper's tools.
    allHouses: async () => (await homes.orderBy('created_at').get()).docs.map((d) => rowOf(d.data())),
    async scoreOf(code, rulesVersion) {
      const h = await read(code);
      if (!h) return null;
      return (h.rules_version === rulesVersion ? h.total : h.past_totals?.[rulesVersion]) ?? null;
    },
  };
}
