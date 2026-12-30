// Beranda video YouTube di ruang party. Daftarnya dari umpan resmi tiap channel, jadi jalan tanpa kunci apa pun.
// Pencarian ke seluruh YouTube memakai YouTube Data API dan baru aktif bila YOUTUBE_API_KEY diisi.
export const KANAL = [
  ['hiburan', 'UCvA9_f5Lwk-poMynabtrZPg'], ['hiburan', 'UC0rzsIrAxF4kCsALP6J2EsA'], ['hiburan', 'UC_SBt2BFBkExq_azj-P5lNA'], ['hiburan', 'UC24_Z2L-8Ki183AI9zJJzNQ'], ['hiburan', 'UCIohHXwCEKxWCLvAguJ-GjA'], ['hiburan', 'UC8zZ084em5pohjs6kk2Bpaw'], ['hiburan', 'UCkAGrHCLFmlK3H2kd6isipg'], ['hiburan', 'UCX6OQ3DkcsbYNE6H8uQQuVA'],
  ['film', 'UC5E0wgsW3JyQEP-DLkGwI2Q'], ['film', 'UCrMqntY4lAQu0JHYFl8Z0nw'], ['film', 'UClcEWkusAXgo3AARbqHP44Q'], ['film', 'UCvC4D8onUfXzvjTOM-dBfEA'], ['film', 'UCuPivVjnfNo4mb3Oog_frZg'],
  ['anime', 'UCxxnxya_32jcKj4yN1_kD7A'], ['anime', 'UC_IRYSp4auq7hKLvziWVH6w'], ['anime', 'UCSMOQeBJ2RAnuFungnQOxLg'],
  ['game', 'UC3J4Q1grz46bdJ7NJLd4DGw'], ['game', 'UCoIiiHof6BJ85PLuLkuxuhw'], ['game', 'UCvh1at6xpV1ytYOAzxmqUsA'], ['game', 'UC4hGmH5sABOA70D4fGb8qNQ'],
  ['musik', 'UC3I2GFN_F8WudD_2jUZbojA'], ['musik', 'UC2Qw1dzXDBAZPwS7zm37g8g'], ['musik', 'UC4eYXhJI4-7wSWc8UNRwD4A'], ['musik', 'UCSJ4gkVC6NrvII8umztf0Ow'],
  ['pengetahuan', 'UCu0yQD7NFMyLu_-TmKa4Hqg'], ['pengetahuan', 'UCpVm7bg6pXKo1Pr6k5kxG9A'], ['pengetahuan', 'UCsXVk37bltHxD1rDPwtNM8Q'], ['pengetahuan', 'UCAuUUnT6oDeKwE6v1NGQxug'], ['pengetahuan', 'UCHnyfMqiRRG1u-2MsSQLbXA'],
  ['masak', 'UCi8sJ-Pyl6eZ_PJIyCx1DiQ'], ['masak', 'UC8rHUssNDJ9YEjfduAqJBmw'], ['masak', 'UCIEv3lZ_tNXHzL3ox-_uUGQ'],
  ['olahraga', 'UC8pYaQzbBBXg9GIOHRvTmDQ'], ['olahraga', 'UCpcTrCXblq78GZrTUTLWeBw'], ['olahraga', 'UCG5qGWdu8nIRZqJ_GgDwQ-w'],
  ['berita', 'UC5BMIWZe9isJXLZZWPWvBlg'], ['berita', 'UCER4rvDnRBPr_ncYW4UCZjg'],
];
const SIMPAN = 30 * 60_000, SIMPAN_CARI = 60 * 60_000, BATAS = 8000;
const NAMA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const baca = (s = '') => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, n) => { const k = d ? Number(d) : h ? parseInt(h, 16) : 0; return k ? (k <= 0x10FFFF ? String.fromCodePoint(k) : '') : NAMA[n] ?? m; }).trim();
const isi = (x, re) => baca((re.exec(x) || [])[1]);

/** Umpan satu channel menjadi daftar video. Shorts dilewati karena tegak dan terlalu singkat untuk ditonton bareng. */
export function bacaUmpan(xml, jenis = '') {
  const kanal = isi(xml, /<title>([^<]*)<\/title>/);
  return xml.split('<entry>').slice(1).filter((e) => !e.includes('/shorts/')).map((e) => ({
    id: isi(e, /<yt:videoId>([\w-]{11})<\/yt:videoId>/), judul: isi(e, /<title>([^<]*)<\/title>/).slice(0, 120), kanal, jenis, waktu: Date.parse(isi(e, /<published>([^<]*)</)) || 0, lihat: Number(isi(e, /<media:statistics views="(\d+)"/)) || 0,
  })).filter((v) => v.id && v.judul);
}

export class YouTube {
  constructor({ key = '', ambil = fetch, now = Date.now, kanal = KANAL } = {}) { Object.assign(this, { key, ambil, now, kanal }); this.umpan = null; this.proses = null; this.hasil = new Map(); }

  /** Semua video beranda. Umpan yang gagal dilewati; bila semuanya gagal, daftar lama tetap dipakai. */
  async beranda() {
    if (this.umpan && this.now() - this.umpan.at < SIMPAN) return this.umpan.video;
    this.proses ||= this.muat().finally(() => { this.proses = null; });
    return this.umpan ? this.umpan.video : this.proses;
  }
  async muat() {
    const semua = await Promise.all(this.kanal.map(async ([jenis, id]) => {
      try { const r = await this.ambil(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { signal: AbortSignal.timeout(BATAS) }); return r.ok ? bacaUmpan(await r.text(), jenis) : []; } catch { return []; }
    }));
    // Satu video dari tiap channel bergiliran, supaya beranda tidak dipenuhi satu channel saja.
    const video = []; for (let i = 0; i < 15; i++) for (const daftar of semua) if (daftar[i]) video.push(daftar[i]);
    if (video.length) this.umpan = { at: this.now(), video };
    return this.umpan?.video || [];
  }

  /** Mencari di seluruh YouTube. Tanpa kunci hasilnya null. */
  async cari(kata) {
    if (!this.key) return null;
    const kunci = kata.toLowerCase(), lama = this.hasil.get(kunci); if (lama && this.now() - lama.at < SIMPAN_CARI) return lama.video;
    const q = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '24', regionCode: 'ID', relevanceLanguage: 'id', safeSearch: 'moderate', q: kata, key: this.key });
    try {
      const r = await this.ambil(`https://www.googleapis.com/youtube/v3/search?${q}`, { signal: AbortSignal.timeout(BATAS) }); if (!r.ok) return null;
      const video = ((await r.json()).items || []).map(({ id, snippet: s }) => ({ id: id?.videoId, judul: baca(s?.title).slice(0, 120), kanal: baca(s?.channelTitle), jenis: '', waktu: Date.parse(s?.publishedAt) || 0, lihat: 0 })).filter((v) => /^[\w-]{11}$/.test(v.id) && v.judul);
      if (this.hasil.size > 300) this.hasil.delete(this.hasil.keys().next().value); this.hasil.set(kunci, { at: this.now(), video }); return video;
    } catch { return null; }
  }
}
