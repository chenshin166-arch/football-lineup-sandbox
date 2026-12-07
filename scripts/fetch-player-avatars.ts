import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getDb } from '../server/db/client.js';

interface RawPlayer {
  id: number;
  canonical_name: string;
  english_name: string;
  aliases: string;
  era?: string;
  default_pos: string;
  is_superstar: number;
  avatar_url: string | null;
}

const SPECIAL_ALIASES: Record<string, string[]> = {
  '贝利': ['Edson Arantes'],
  '马拉多纳': ['Diego Maradona'],
  '克里斯蒂亚诺·罗纳尔多': ['Cristiano Ronaldo'],
  '梅西': ['Lionel Messi'],
  '齐达内': ['Zinedine Zidane'],
  '克鲁伊夫': ['Johan Cruyff'],
  '贝肯鲍尔': ['Franz Beckenbauer'],
  '雅辛': ['Lev Yashin'],
  '罗纳尔多': ['Ronaldo Nazario', 'Ronaldo'],
  '罗纳尔迪尼奥': ['Ronaldinho'],
  '卡卡': ['Kaka'],
  '哈维': ['Xavi Hernandez', 'Xavi'],
  '伊涅斯塔': ['Andres Iniesta'],
  '迪斯蒂法诺': ['Alfredo Di Stefano'],
  '普斯卡什': ['Ferenc Puskas'],
  '盖德·穆勒': ['Gerd Muller'],
  '马特乌斯': ['Lothar Matthaus'],
  '利利安·图拉姆': ['Lilian Thuram'],
  '埃德米尔森': ['Edmilson'],
  '菲利普·拉姆': ['Philipp Lahm'],
};

let workingKey = '123';

function posCategory(pos: string): string {
  const p = (pos || '').toUpperCase();
  if (p === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'DEF'].includes(p)) return 'DEF';
  if (['CDM', 'CM', 'CAM', 'LM', 'RM', 'MID'].includes(p)) return 'MID';
  return 'FWD';
}

function matchPos(defaultPos: string, apiPos?: string | null): boolean {
  if (!apiPos) return true;
  const cat = posCategory(defaultPos);
  const ap = apiPos.toLowerCase();
  if (cat === 'GK') return ap.includes('goal') || ap.includes('gk');
  if (cat === 'DEF') return ap.includes('def') || ap.includes('back');
  if (cat === 'MID') return ap.includes('mid') || ap.includes('wing');
  return ap.includes('forw') || ap.includes('strik') || ap.includes('wing') || ap.includes('attack');
}

async function fetchTheSportsDb(name: string): Promise<any> {
  const keysToTry = ['123'];
  for (const k of keysToTry) {
    const url = 'https://www.thesportsdb.com/api/v1/json/' + k + '/searchplayers.php?p=' + encodeURIComponent(name);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        workingKey = k;
        return json;
      } catch {}
    } catch {}
  }
  return null;
}

async function fetchWikipediaImage(names: string[], canonicalName: string): Promise<string | null> {
  const titles = Array.from(
    new Set(
      [
        ...names,
        ...names.map((n) => `${n} (footballer)`),
        canonicalName,
      ].filter(Boolean)
    )
  );
  for (const lang of ['en', 'es', 'it', 'pt', 'de', 'fr', 'zh']) {
    const url =
      `https://${lang}.wikipedia.org/w/api.php?action=query&titles=` +
      encodeURIComponent(titles.join('|')) +
      '&prop=pageimages|pageprops&format=json&pithumbsize=400&redirects=1';
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'FootballSandbox/1.0 (https://github.com/sandbox)' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      for (const page of Object.values(data.query?.pages || {}) as any[]) {
        if (page?.thumbnail?.source && !page?.pageprops?.disambiguation) {
          return String(page.thumbnail.source).replace(/\?utm_source=.*$/, '');
        }
      }
    } catch {}
  }
  return null;
}

async function fetchWikidata(name: string): Promise<string | null> {
  const clean = name.replace(/"/g, '\\"');
  const sparql = 'SELECT ?pic WHERE { ?item rdfs:label "' + clean + '"@en; wdt:P106 wd:Q937857; wdt:P18 ?pic. } LIMIT 1';
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'FootballSandbox/1.0 (https://github.com/sandbox)' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const picUri = data.results?.bindings?.[0]?.pic?.value;
    if (picUri) {
      if (picUri.includes('Special:FilePath')) return picUri + '?width=400';
      const fname = picUri.split('/').pop();
      return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(fname || '') + '?width=400';
    }
  } catch {}
  return null;
}

const NON_PLAYING_BAN = /\b(shirt|jersey|kit|trikot|maillot|signed|autograph|memorabilia|ebay|etsy|shop|store|coach|coaching|manager|managing|boss|trainer|entrenador|allenatore|suit|tuxedo|blazer|necktie|bow\s*tie|president|senator|minister|politician|pundit|commentator|studio|press\s*conference|interview|festival|cannes|red\s*carpet|gala|ceremony|funeral|memorial|statue|bust|sculpture|painting|drawing|sketch|cartoon|caricature|figurine|doll|toy|lego|futbin|futhead|sofifa|fifa\s*\d+|pes\s*\d+|efootball|subbuteo|panini|sticker|trading\s*card)\b/i;

async function fetchBingPlayingCareerImage(englishName: string, canonicalName: string): Promise<string | null> {
  const q = `${englishName} footballer player match action`;
  const url = 'https://www.bing.com/images/async?q=' + encodeURIComponent(q) + '&ensearch=1&first=0&count=30';
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const lastToken = englishName.trim().split(/\s+/).pop()?.toLowerCase() || '';
    for (const m of html.matchAll(/m="(\{[^"]+\})"/g)) {
      try {
        const item = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
        const txt = `${item.t || ''} ${item.murl || ''}`;
        if (NON_PLAYING_BAN.test(txt)) continue;
        if (lastToken.length >= 3 && !txt.toLowerCase().includes(lastToken) && !txt.includes(canonicalName)) continue;
        if (item.turl) return String(item.turl);
      } catch {}
    }
  } catch {}
  return null;
}

async function resolvePlayerImageUrl(p: RawPlayer): Promise<string | null> {
  const names: string[] = [];
  if (SPECIAL_ALIASES[p.canonical_name]) {
    names.push(...SPECIAL_ALIASES[p.canonical_name]);
  }
  const noAccents = (p.english_name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (noAccents && !names.includes(noAccents)) {
    names.push(noAccents);
  }
  if (p.english_name && !names.includes(p.english_name)) {
    names.push(p.english_name);
  }

  if (p.era !== 'LEGEND') {
    for (const name of names) {
      const data = await fetchTheSportsDb(name);
      if (data?.player?.length) {
        const soccer = data.player.filter((it: any) => {
          const sport = (it.strSport || '').toLowerCase();
          const pos = (it.strPosition || '').toLowerCase();
          return (sport === 'soccer' || sport === 'football') && !pos.includes('manager') && !pos.includes('coach');
        });
        if (!soccer.length) continue;
        soccer.sort((a: any, b: any) => {
          const aPos = matchPos(p.default_pos, a.strPosition) ? 2 : 0;
          const bPos = matchPos(p.default_pos, b.strPosition) ? 2 : 0;
          const aCut = a.strCutout ? 1 : 0;
          const bCut = b.strCutout ? 1 : 0;
          return (bCut + bPos) - (aCut + aPos);
        });
        const best = soccer[0];
        const img = best?.strCutout || best?.strThumb;
        if (img) return img;
      }
    }
  }

  const bingImg = await fetchBingPlayingCareerImage(p.english_name || names[0] || p.canonical_name, p.canonical_name);
  if (bingImg) return bingImg;

  for (const name of names) {
    const wikiImg = await fetchWikidata(name);
    if (wikiImg) return wikiImg;
  }
  return fetchWikipediaImage(names, p.canonical_name);
}

function normalizeWithPython(buf: Buffer, outPath: string): boolean {
  const py = 'import sys, io; from PIL import Image\ntry:\n  d = sys.stdin.buffer.read()\n  im = Image.open(io.BytesIO(d)).convert("RGBA")\n  b = im.getbbox()\n  if b: im = im.crop(b)\n  w, h = im.size\n  s = min(240/max(1,w), 240/max(1,h))\n  nw, nh = max(1,int(w*s)), max(1,int(h*s))\n  im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)\n  c = Image.new("RGBA", (256, 256), (0,0,0,0))\n  c.paste(im_r, ((256-nw)//2, max(4, (256-nh)//3)), im_r)\n  c.save(sys.argv[1], "WEBP", quality=90)\nexcept: sys.exit(1)';
  try {
    const res = spawnSync('python', ['-c', py, outPath], { input: buf, timeout: 10000 });
    return res.status === 0;
  } catch { return false; }
}

function saveAvatar(buf: Buffer, outPath: string): void {
  if (!normalizeWithPython(buf, outPath)) {
    writeFileSync(outPath, buf);
  }
}

function syncSqlSeed(avatarsDir: string, db: any): void {
  const sqlPath = path.resolve('server/db/players_catalog_1000.sql');
  if (!existsSync(sqlPath)) return;
  const files = readdirSync(avatarsDir).filter(f => f.endsWith('.webp'));
  const rows = db.prepare('SELECT id, canonical_name FROM players_catalog').all() as { id: number; canonical_name: string }[];
  const idToName = new Map(rows.map(r => [r.id, r.canonical_name]));
  const avatarMap = new Map<string, string>();
  for (const f of files) {
    const id = Number(f.replace('.webp', ''));
    const name = idToName.get(id);
    if (name) avatarMap.set(name, '/avatars/players/' + id + '.webp');
  }
  const content = readFileSync(sqlPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const regex = /^INSERT OR REPLACE INTO players_catalog \([^)]+\) VALUES \('(?<canonical>[^']+)', '(?<english>.*?)', '(?<aliases>.*?)', '(?<era>[^']+)', '(?<pos>[^']+)', '(?<avatar>.*?)', '(?<hints>.*?)', (?<superstar>\d+)\);$/;
  let changed = false;
  const newLines = lines.map(line => {
    const m = regex.exec(line);
    if (!m || !m.groups) return line;
    const { canonical, english, aliases, era, pos, avatar, hints, superstar } = m.groups;
    const target = avatarMap.get(canonical);
    if (target && avatar !== target) {
      changed = true;
      return "INSERT OR REPLACE INTO players_catalog (canonical_name, english_name, aliases, era, default_pos, avatar_url, hint_tags, is_superstar) VALUES ('" + canonical + "', '" + english + "', '" + aliases + "', '" + era + "', '" + pos + "', '" + target + "', '" + hints + "', " + superstar + ");";
    }
    return line;
  });
  if (changed) writeFileSync(sqlPath, newLines.join('\n'), 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  let limit = 24;
  let concurrency = 5;
  let fetchAll = false;
  let targetNames: string[] = [];

  for (const a of args) {
    if (a === '--all') fetchAll = true;
    else if (a.startsWith('--limit=')) limit = parseInt(a.slice(8), 10) || 24;
    else if (a.startsWith('--concurrency=')) concurrency = parseInt(a.slice(14), 10) || 5;
    else if (a.startsWith('--names=')) targetNames = a.slice(8).split(',').map((s) => s.trim()).filter(Boolean);
  }

  const db = getDb();
  const avatarsDir = path.resolve('public/avatars/players');
  mkdirSync(avatarsDir, { recursive: true });

  const allPlayers = db.prepare(
    'SELECT id, canonical_name, english_name, aliases, era, default_pos, is_superstar, avatar_url FROM players_catalog ORDER BY is_superstar DESC, id ASC'
  ).all() as RawPlayer[];

  const targets =
    targetNames.length > 0
      ? allPlayers.filter((p) => targetNames.includes(p.canonical_name))
      : fetchAll
      ? allPlayers
      : allPlayers.slice(0, limit);
  console.log('[fetch-player-avatars] Targets: ' + targets.length + ', Concurrency: ' + concurrency + ', All: ' + fetchAll);

  const updateDbStmt = db.prepare('UPDATE players_catalog SET avatar_url = ? WHERE id = ?');
  let downloadedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  const queue = [...targets];
  async function worker() {
    while (queue.length > 0) {
      const p = queue.shift();
      if (!p) break;
      const targetFile = path.join(avatarsDir, p.id + '.webp');
      const avatarWebPath = '/avatars/players/' + p.id + '.webp';

      if (existsSync(targetFile) && statSync(targetFile).size > 0) {
        skippedCount++;
        if (p.avatar_url !== avatarWebPath) updateDbStmt.run(avatarWebPath, p.id);
        continue;
      }

      try {
        const imgUrl = await resolvePlayerImageUrl(p);
        if (imgUrl) {
          const res = await fetch(imgUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) {
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > 100) {
              saveAvatar(buf, targetFile);
              updateDbStmt.run(avatarWebPath, p.id);
              downloadedCount++;
              console.log('✓ [' + p.id + '] ' + p.canonical_name + ' (' + p.english_name + ') -> ' + targetFile);
              await new Promise(r => setTimeout(r, 120));
              continue;
            }
          }
        }
        failedCount++;
        console.warn('✗ [' + p.id + '] ' + p.canonical_name + ' (' + p.english_name + '): not found');
      } catch (e: any) {
        failedCount++;
        console.warn('! [' + p.id + '] ' + p.canonical_name + ' error: ' + (e?.message || e));
      }
      await new Promise(r => setTimeout(r, 120));
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker());
  await Promise.all(workers);

  syncSqlSeed(avatarsDir, db);

  console.log('[fetch-player-avatars] Done. Downloaded: ' + downloadedCount + ', Skipped: ' + skippedCount + ', Failed: ' + failedCount);
}

main().catch(err => {
  console.error('[fetch-player-avatars] Fatal:', err);
  process.exit(1);
});
