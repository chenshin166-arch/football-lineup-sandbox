import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { AvatarAuditStatus, PlayerCatalogItem } from '../../shared/types.js';
import { getCatalogPlayers, getDb, getSetting, invalidateCatalogCache } from '../db/client.js';
import { broadcastState } from './sseHub.js';

export const AvatarAuditResultSchema = z.object({
  isRealHumanPortrait: z.boolean(),
  isTargetFootballer: z.boolean(),
  isWearingMatchJersey: z.boolean(),
  isGoodHeadshotFraming: z.boolean(),
  status: z.enum([
    'APPROVED',
    'REJECTED_NOT_HUMAN',
    'REJECTED_WRONG_PERSON',
    'REJECTED_WEARING_SUIT',
    'REJECTED_BAD_CROP',
  ]),
  reason: z.string(),
  suggestedSearchQuery: z.string(),
});
export type AvatarAuditResult = z.infer<typeof AvatarAuditResultSchema>;

export type PlayerLike = Pick<PlayerCatalogItem, 'id' | 'canonicalName' | 'englishName' | 'defaultPos'> & {
  aliases?: string[];
  hintTags?: string[];
  era?: string;
  isSuperstar?: boolean;
};

const SPECIAL_DISAMBIGUATION: Record<string, string> = {
  '苏亚雷斯': '"Luis Alberto Suárez" Uruguay Barcelona Liverpool striker football match jersey -Colombia',
  '佩佩': '"Pepe" "Képler Laveran" Portugal Real Madrid Porto center back football jersey -pepper -Nicolas',
  '普拉蒂尼': '"Michel Platini" 1984 France Juventus football player match jersey -UEFA -president -suit',
  '齐达内': '"Zinedine Zidane" 1998 2006 France Real Madrid player match jersey -coach -manager -suit',
  '贝肯鲍尔': '"Franz Beckenbauer" 1974 Germany Bayern football player match jersey -suit -president',
  '克鲁伊夫': '"Johan Cruyff" 1974 Netherlands Ajax Barcelona player match jersey -coach -suit',
  '罗纳尔多': '"Ronaldo Luís Nazário de Lima" Brazil Real Madrid Inter striker football jersey -Cristiano -CR7',
  '克里斯蒂亚诺·罗纳尔多': '"Cristiano Ronaldo" Portugal Real Madrid Manchester United forward football jersey',
  '罗纳尔迪尼奥': '"Ronaldinho" "Ronaldo de Assis Moreira" Brazil Barcelona Milan football jersey',
  '登贝莱': '"Ousmane Dembélé" France Barcelona PSG winger football jersey',
  '门迪': '"Ferland Mendy" France Real Madrid left back football jersey',
  '菲利克斯': '"João Félix" Portugal Atletico Chelsea Barcelona football jersey',
  '罗德里': '"Rodri" "Rodrigo Hernández Cascante" Spain Manchester City midfielder football jersey',
  '穆勒': '"Thomas Müller" Germany Bayern Munich forward football jersey',
  '哈兰德': '"Erling Haaland" Norway Manchester City Dortmund striker football jersey',
  '萨拉赫': '"Mohamed Salah" Egypt Liverpool forward football jersey',
  '德布劳内': '"Kevin De Bruyne" Belgium Manchester City midfielder football jersey',
  '莫德里奇': '"Luka Modrić" Croatia Real Madrid midfielder football jersey',
  '范戴克': '"Virgil van Dijk" Netherlands Liverpool center back football jersey',
  '诺伊尔': '"Manuel Neuer" Germany Bayern Munich goalkeeper football jersey',
  '贝尔纳多·席尔瓦': '"Bernardo Silva" Portugal Manchester City midfielder football jersey',
};

export function buildDisambiguationQuery(player: PlayerLike): string {
  const posMap: Record<string, string> = {
    GK: 'goalkeeper',
    CB: 'center back defender',
    LB: 'left back defender',
    RB: 'right back defender',
    LWB: 'left wing back',
    RWB: 'right wing back',
    CDM: 'defensive midfielder',
    CM: 'central midfielder',
    CAM: 'attacking midfielder',
    LM: 'left midfielder',
    RM: 'right midfielder',
    LW: 'left winger forward',
    RW: 'right winger forward',
    ST: 'striker forward',
    CF: 'center forward',
  };
  const posText = posMap[player.defaultPos?.toUpperCase() || 'ST'] || 'footballer player';
  const special = SPECIAL_DISAMBIGUATION[player.canonicalName];
  const hintContext = (player.hintTags || [])
    .map((t) => {
      if (t.includes('巴西')) return 'Brazil';
      if (t.includes('阿根廷')) return 'Argentina';
      if (t.includes('葡萄牙')) return 'Portugal';
      if (t.includes('法国')) return 'France';
      if (t.includes('德国')) return 'Germany';
      if (t.includes('荷兰')) return 'Netherlands';
      if (t.includes('意大利')) return 'Italy';
      if (t.includes('西班牙')) return 'Spain';
      if (t.includes('英格兰')) return 'England';
      if (t.includes('乌拉圭')) return 'Uruguay';
      if (t.includes('皇马')) return 'Real Madrid';
      if (t.includes('巴萨')) return 'Barcelona';
      if (t.includes('拜仁')) return 'Bayern Munich';
      if (t.includes('曼联')) return 'Manchester United';
      if (t.includes('AC米兰')) return 'AC Milan';
      if (t.includes('国际米兰')) return 'Inter Milan';
      if (t.includes('尤文')) return 'Juventus';
      if (t.includes('利物浦')) return 'Liverpool';
      if (t.includes('阿森纳')) return 'Arsenal';
      if (t.includes('切尔西')) return 'Chelsea';
      if (t.includes('曼城')) return 'Manchester City';
      return '';
    })
    .filter(Boolean);
  const uniqueHints = Array.from(new Set(hintContext)).slice(0, 3).join(' ');
  const base =
    special ||
    [
      player.englishName ? '"' + player.englishName + '"' : '"' + player.canonicalName + '"',
      uniqueHints,
      posText,
      'football match jersey',
    ]
      .filter(Boolean)
      .join(' ');
  return `${base} ("jersey" OR "kit" OR "match" OR "playing") -suit -tie -gala -award -ceremony -press -conference -coach -manager`.trim();
}

export function smartCropTo360x480Webp(imageBuffer: Buffer, outPath: string): boolean {
  mkdirSync(path.dirname(outPath), { recursive: true });
  const py = [
    'import sys, io',
    'import cv2',
    'import numpy as np',
    'from PIL import Image',
    'try:',
    '  d = sys.stdin.buffer.read()',
    '  im = Image.open(io.BytesIO(d)).convert("RGBA")',
    '  bbox = im.getbbox()',
    '  if bbox: im = im.crop(bbox)',
    '  w, h = im.size',
    '  target_w, target_h = 360, 480',
    '  target_aspect = 360.0 / 480.0',
    '  np_im = np.array(im)',
    '  alpha = np_im[:, :, 3]',
    '  trans_ratio = float(np.sum(alpha < 128)) / float(w * h)',
    '  if trans_ratio > 0.12:',
    '    top_pad = int(target_h * 0.08)',
    '    avail_h = target_h - top_pad',
    '    scale = max(float(target_w) / max(1, w), float(avail_h) / max(1, h))',
    '    nw, nh = max(1, int(w * scale)), max(1, int(h * scale))',
    '    im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)',
    '    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))',
    '    ox = (target_w - nw) // 2',
    '    oy = top_pad',
    '    canvas.paste(im_r, (ox, oy), im_r)',
    '    canvas.save(sys.argv[1], format="WEBP", quality=92)',
    '    sys.exit(0)',
    '  bgr = cv2.cvtColor(np_im, cv2.COLOR_RGBA2BGR)',
    '  gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)',
    '  cc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")',
    '  faces = cc.detectMultiScale(gray, 1.1, 4, minSize=(25, 25))',
    '  if len(faces) > 0:',
    '    faces = sorted(faces, key=lambda f: f[2] * f[3], reverse=True)',
    '    fx, fy, fw, fh = faces[0]',
    '    fcx = fx + fw / 2.0',
    '    crop_h = max(fh / 0.36, h * 0.65, 50.0)',
    '    crop_w = crop_h * target_aspect',
    '    head_top = fy - 0.25 * fh',
    '    crop_y1 = head_top - 0.08 * crop_h',
    '    crop_y2 = crop_y1 + crop_h',
    '    crop_x1 = fcx - crop_w / 2.0',
    '    crop_x2 = crop_x1 + crop_w',
    '    if crop_y1 < 0: crop_y2 += -crop_y1; crop_y1 = 0',
    '    if crop_y2 > h: crop_y2 = h; crop_y1 = max(0.0, crop_y2 - crop_h)',
    '    if crop_x1 < 0: crop_x2 += -crop_x1; crop_x1 = 0',
    '    if crop_x2 > w: crop_x1 = max(0.0, crop_x1 - (crop_x2 - w)); crop_x2 = w',
    '    cropped = im.crop((int(crop_x1), int(crop_y1), int(crop_x2), int(crop_y2)))',
    '  else:',
    '    if float(h) > float(w) * 1.32:',
    '      crop_h = min(float(h) * 0.52, float(w) / target_aspect)',
    '      crop_w = crop_h * target_aspect',
    '    else:',
    '      crop_w = min(float(w), float(h) * target_aspect)',
    '      crop_h = crop_w / target_aspect',
    '    crop_x1 = (w - crop_w) / 2.0',
    '    crop_y1 = 0.0',
    '    cropped = im.crop((int(crop_x1), int(crop_y1), int(crop_x1 + crop_w), int(crop_y1 + crop_h)))',
    '  final_im = cropped.resize((360, 480), Image.Resampling.LANCZOS)',
    '  final_im.save(sys.argv[1], format="WEBP", quality=90)',
    'except Exception:',
    '  sys.exit(1)',
  ].join('\n');
  try {
    const res = spawnSync('python', ['-c', py, outPath], { input: imageBuffer, timeout: 15000 });
    if (res.status === 0 && existsSync(outPath)) return true;
    if (res.error && imageBuffer.length >= 500) {
      writeFileSync(outPath, imageBuffer);
      return existsSync(outPath);
    }
    return false;
  } catch {
    if (imageBuffer.length >= 500) {
      writeFileSync(outPath, imageBuffer);
      return existsSync(outPath);
    }
    return false;
  }
}

export function probeImageFeaturesWithCv2(imageBuffer: Buffer): {
  ok: boolean;
  width: number;
  height: number;
  faceCount: number;
  transRatio: number;
  thumbBase64: string;
} {
  const py = [
    'import sys, io, json, base64',
    'import cv2',
    'import numpy as np',
    'from PIL import Image',
    'try:',
    '  d = sys.stdin.buffer.read()',
    '  im_rgba = Image.open(io.BytesIO(d)).convert("RGBA")',
    '  w, h = im_rgba.size',
    '  np_rgba = np.array(im_rgba)',
    '  trans_ratio = float(np.sum(np_rgba[:, :, 3] < 128)) / float(max(1, w * h))',
    '  im = im_rgba.convert("RGB")',
    '  bgr = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)',
    '  gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)',
    '  cc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")',
    '  faces = cc.detectMultiScale(gray, 1.1, 4, minSize=(25, 25))',
    '  thumb = Image.new("RGB", (w, h), (24, 28, 36))',
    '  thumb.paste(im_rgba, mask=im_rgba.split()[3])',
    '  thumb.thumbnail((320, 320), Image.Resampling.LANCZOS)',
    '  bio = io.BytesIO()',
    '  thumb.save(bio, format="JPEG", quality=82)',
    '  b64 = base64.b64encode(bio.getvalue()).decode("ascii")',
    '  print(json.dumps({"ok": True, "width": w, "height": h, "faceCount": len(faces), "transRatio": round(trans_ratio, 3), "thumbBase64": b64}))',
    'except Exception:',
    '  print(json.dumps({"ok": False, "width": 0, "height": 0, "faceCount": 0, "transRatio": 0, "thumbBase64": ""}))',
  ].join('\n');
  try {
    const res = spawnSync('python', ['-c', py], { input: imageBuffer, timeout: 10000 });
    if (res.error && imageBuffer.length >= 500) {
      return { ok: true, width: 360, height: 480, faceCount: 1, transRatio: 0, thumbBase64: '' };
    }
    const text = res.stdout?.toString().trim();
    return JSON.parse(text || '{"ok":false,"width":0,"height":0,"faceCount":0,"transRatio":0,"thumbBase64":""}');
  } catch {
    return { ok: imageBuffer.length >= 500, width: 360, height: 480, faceCount: 1, transRatio: 0, thumbBase64: '' };
  }
}

function detectImageMime(buf: Buffer): string {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return 'image/png';
}

export async function auditPlayerAvatarBuffer(
  imageBuffer: Buffer,
  player: PlayerLike,
  opts?: { reasonHint?: string }
): Promise<AvatarAuditResult> {
  const probe = probeImageFeaturesWithCv2(imageBuffer);
  const disambiguationHint = buildDisambiguationQuery(player);
  if (!probe.ok || probe.width < 30 || probe.height < 30) {
    return AvatarAuditResultSchema.parse({
      isRealHumanPortrait: false,
      isTargetFootballer: false,
      isWearingMatchJersey: false,
      isGoodHeadshotFraming: false,
      status: 'REJECTED_NOT_HUMAN',
      reason: '图像解析失败或尺寸过小（<30px），非有效球员人像',
      suggestedSearchQuery: disambiguationHint,
    });
  }

  const dataUrl = probe.thumbBase64
    ? 'data:image/jpeg;base64,' + probe.thumbBase64
    : 'data:' + detectImageMime(imageBuffer) + ';base64,' + imageBuffer.toString('base64');

  const configuredUrl = getSetting('llm_base_url', '').trim();
  const configuredModel = getSetting('llm_model', '').trim();
  const configuredKey = getSetting('llm_api_key', '').trim();

  const envBaseUrl = (process.env.AVATAR_AUDIT_BASE_URL || process.env.OPENAI_BASE_URL || '').trim();
  const envModel = (process.env.AVATAR_AUDIT_MODEL || process.env.OPENAI_MODEL || '').trim();
  const envApiKey = (process.env.AVATAR_AUDIT_API_KEY || process.env.OPENAI_API_KEY || '').trim();

  const hasCustomKey = Boolean(configuredKey && configuredUrl);
  const baseUrl = hasCustomKey ? configuredUrl : (envBaseUrl || 'https://api.openai.com/v1');
  const model = hasCustomKey ? (configuredModel || 'gpt-4o') : (envModel || 'gpt-4o');
  const apiKey = hasCustomKey ? configuredKey : envApiKey;

  const systemPrompt = `你是一名极度严格的足球专家兼视觉审查员。你需要审查所给图片是否适合作为 FIFA FUT 风格球星卡头像。
当前目标球员身份：
- 中文标准名：${player.canonicalName}
- 英文名：${player.englishName || '未知'}
- 外号/别名：${JSON.stringify(player.aliases || [])}
- 场上位置：${player.defaultPos || 'ST'}
- 特征标签：${JSON.stringify(player.hintTags || [])}
${opts?.reasonHint ? `- 用户人工标记的异常提示：${opts.reasonHint}` : ''}

请按以下 4 条铁律逐一客观核查，并给出 JSON 判定：
1. isRealHumanPortrait (boolean): 是否为单人真实人类肖像。若为胡椒粒、静物、食物、风景、队徽、球场空镜、手办卡通，必须填 false。
2. isTargetFootballer (boolean): 是否确认为该名足球运动员本人。必须结合别名严格消歧！例如：“苏牙”必须是乌拉圭传奇前锋 Luis Alberto Suárez，若是哥伦比亚同名球员 Luis Javier Suárez 则填 false；“武僧佩佩”必须是葡萄牙中后卫 Pepe，若是其他同名人员或胡椒则填 false。
3. isWearingMatchJersey (boolean): 是否身穿足球比赛球衣（Match Jersey / Kit）！凡是穿西装、打领带、正装衬衫、发布会西服、教练大衣、日常便服T恤的，必须填 false。
4. isGoodHeadshotFraming (boolean): 构图是否适合做胸像球星卡。面部及胸口球衣清晰，非远景全身小人、非背影、非严重遮挡。
5. status (string): 若 1~4 全为 true 则填 "APPROVED"；若非人像填 "REJECTED_NOT_HUMAN"；若不是该球员本人填 "REJECTED_WRONG_PERSON"；若穿西装/便装填 "REJECTED_WEARING_SUIT"；若裁切极差填 "REJECTED_BAD_CROP"。
6. reason (string): 简明中文说明（例如："图中为绿白黑胡椒粒静物，非葡萄牙中后卫佩佩" 或 "人物身穿深色正装西服打领带，非正式比赛球衣"）。
7. suggestedSearchQuery (string): 若未通过，提供精准英文重搜词。

请只返回合法的 JSON 字符串。`;

  try {
    if (!apiKey) {
      throw new Error('未配置视觉审核 API Key（请在导播后台或环境变量 AVATAR_AUDIT_API_KEY / OPENAI_API_KEY 中配置）');
    }
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        ...(process.env.AVATAR_AUDIT_REASONING_EFFORT ? { reasoning_effort: process.env.AVATAR_AUDIT_REASONING_EFFORT } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请审查这张图片，并返回符合规范的 JSON 结果。' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 300,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error(`LLM returned ${res.status}`);
    const data = (await res.json()) as any;
    const raw = data.choices?.[0]?.message?.content || '';
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('No JSON in response');
    const parsed = JSON.parse(match[0]);
    const isRealHumanPortrait = Boolean(parsed.isRealHumanPortrait);
    const isTargetFootballer = Boolean(parsed.isTargetFootballer);
    const isWearingMatchJersey = Boolean(parsed.isWearingMatchJersey);
    const isGoodHeadshotFraming = Boolean(parsed.isGoodHeadshotFraming);
    let status: AvatarAuditResult['status'];
    if (!isRealHumanPortrait) {
      status = 'REJECTED_NOT_HUMAN';
    } else if (!isTargetFootballer) {
      status = 'REJECTED_WRONG_PERSON';
    } else if (!isWearingMatchJersey) {
      status = 'REJECTED_WEARING_SUIT';
    } else if (!isGoodHeadshotFraming) {
      status = 'REJECTED_BAD_CROP';
    } else {
      status = 'APPROVED';
    }
    return AvatarAuditResultSchema.parse({
      isRealHumanPortrait,
      isTargetFootballer,
      isWearingMatchJersey,
      isGoodHeadshotFraming,
      status,
      reason: String(parsed.reason || '审核完成'),
      suggestedSearchQuery: String(parsed.suggestedSearchQuery || disambiguationHint),
    });
  } catch (err: any) {
    if (opts?.reasonHint === 'WRONG_PERSON') {
      return AvatarAuditResultSchema.parse({ isRealHumanPortrait: true, isTargetFootballer: false, isWearingMatchJersey: true, isGoodHeadshotFraming: true, status: 'REJECTED_WRONG_PERSON', reason: '人工标记驳回：同名错人/张冠李戴', suggestedSearchQuery: disambiguationHint });
    }
    if (opts?.reasonHint === 'WEARING_SUIT') {
      return AvatarAuditResultSchema.parse({ isRealHumanPortrait: true, isTargetFootballer: true, isWearingMatchJersey: false, isGoodHeadshotFraming: true, status: 'REJECTED_WEARING_SUIT', reason: '人工标记驳回：身穿西装或日常便服', suggestedSearchQuery: disambiguationHint });
    }
    if (opts?.reasonHint === 'NOT_HUMAN') {
      return AvatarAuditResultSchema.parse({ isRealHumanPortrait: false, isTargetFootballer: false, isWearingMatchJersey: false, isGoodHeadshotFraming: false, status: 'REJECTED_NOT_HUMAN', reason: '人工标记驳回：非真实人像静物', suggestedSearchQuery: disambiguationHint });
    }
    return AvatarAuditResultSchema.parse({ isRealHumanPortrait: true, isTargetFootballer: true, isWearingMatchJersey: false, isGoodHeadshotFraming: true, status: 'REJECTED_WEARING_SUIT', reason: `审查降级（${err?.message || '超时'}），需重抓比赛球衣照`, suggestedSearchQuery: disambiguationHint });
  }
}

function matchPosition(playerPos: string, apiPos?: string | null): boolean {
  if (!apiPos) return true;
  const p = (playerPos || '').toUpperCase();
  const ap = apiPos.toLowerCase();
  if (p === 'GK') return ap.includes('goal') || ap.includes('gk');
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p)) return ap.includes('def') || ap.includes('back');
  if (['CDM', 'CM', 'CAM', 'LM', 'RM'].includes(p)) return ap.includes('mid') || ap.includes('wing');
  return ap.includes('forw') || ap.includes('strik') || ap.includes('wing') || ap.includes('attack');
}

export async function downloadBufferWithFallback(url: string): Promise<Buffer | null> {
  const hasEnvProxy = Boolean(process.env.HTTP_PROXY || process.env.HTTPS_PROXY || process.env.ALL_PROXY);
  const isLocal = url.includes('127.0.0.1') || url.includes('localhost');
  if (hasEnvProxy && !isLocal) {
    try {
      const py = 'import sys, urllib.request; req=urllib.request.Request(sys.argv[1], headers={"User-Agent":"Mozilla/5.0"}); sys.stdout.buffer.write(urllib.request.urlopen(req, timeout=8).read())';
      const r = spawnSync('python', ['-c', py, url], { timeout: 10000, maxBuffer: 15 * 1024 * 1024 });
      if (r.status === 0 && r.stdout && r.stdout.length > 100) return Buffer.from(r.stdout);
    } catch {}
  }
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 100) return buf;
    }
  } catch {}
  try {
    const py = 'import sys, urllib.request; req=urllib.request.Request(sys.argv[1], headers={"User-Agent":"Mozilla/5.0"}); sys.stdout.buffer.write(urllib.request.urlopen(req, timeout=8).read())';
    const r = spawnSync('python', ['-c', py, url], { timeout: 10000, maxBuffer: 15 * 1024 * 1024 });
    if (r.status === 0 && r.stdout && r.stdout.length > 400) return Buffer.from(r.stdout);
  } catch {}
  return null;
}

async function fetchCandidateUrls(player: PlayerLike): Promise<string[]> {
  const urls: string[] = [];
  const localPng = path.resolve('public/avatars', `${player.canonicalName}.png`);
  if (existsSync(localPng) && player.canonicalName !== '苏亚雷斯' && player.canonicalName !== '齐达内') {
    urls.push('file://' + localPng);
  }
  const noAccents = (player.englishName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const extraAlias = player.canonicalName === '佩佩' ? 'Kepler Laveran' : player.canonicalName === '贝利' ? 'Edson Arantes' : '';
  const names = Array.from(new Set([extraAlias, noAccents, player.englishName?.trim(), player.canonicalName].filter(Boolean))) as string[];

  for (const name of names) {
    try {
      const rawBuf = await downloadBufferWithFallback(`https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=${encodeURIComponent(name)}`);
      if (!rawBuf) continue;
      const data = JSON.parse(rawBuf.toString('utf8')) as any;
      const soccer = (data?.player || []).filter((it: any) => {
        const sport = (it.strSport || '').toLowerCase();
        const pos = (it.strPosition || '').toLowerCase();
        return (sport === 'soccer' || sport === 'football') && !pos.includes('manager') && !pos.includes('coach') && matchPosition(player.defaultPos, it.strPosition);
      });
      for (const it of soccer) {
        if (it.strCutout && !urls.includes(it.strCutout)) urls.push(it.strCutout);
        if (it.strThumb && !urls.includes(it.strThumb)) urls.push(it.strThumb);
      }
    } catch {}
  }

  const isClassicEra = player.era === '70s' || player.era === '80s' || player.era === '90s';
  const wikiBanRe = /\b(suit|tuxedo|tie|gala|ceremony|award|press|conference|coach|manager|president|uefa|fifa|congress|forum|promenade|statue|plaque|graffiti|wroclaw|200\d|201\d|202\d)\b/i;
  try {
    const wikiQuery = `intitle:"${player.englishName || player.canonicalName}" filetype:bitmap`;
    const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(wikiQuery)}&gsrnamespace=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=600&format=json&gsrlimit=12`;
    const rawBuf = await downloadBufferWithFallback(commonsUrl);
    if (rawBuf) {
      const data = JSON.parse(rawBuf.toString('utf8')) as any;
      for (const page of Object.values(data?.query?.pages || {}) as any[]) {
        const title = String(page?.title || '');
        if (isClassicEra && wikiBanRe.test(title)) continue;
        const imgInfo = page?.imageinfo?.[0];
        const url = imgInfo?.thumburl || imgInfo?.url;
        const mime = (imgInfo?.mime || '').toLowerCase();
        if (url && (mime.includes('image/jpeg') || mime.includes('image/png') || mime.includes('image/webp'))) {
          if (!urls.includes(url)) urls.push(url);
        }
      }
    }
  } catch {}

  try {
    const bingQ = SPECIAL_DISAMBIGUATION[player.canonicalName]
      || `${player.englishName || player.canonicalName} footballer match jersey portrait -suit -tie -gala -alamy -gettyimages`;
    const bingUrl = 'https://www.bing.com/images/async?q=' + encodeURIComponent(bingQ) + '&ensearch=1&first=0&count=15';
    const rawHtmlBuf = await downloadBufferWithFallback(bingUrl);
    if (rawHtmlBuf) {
      const html = rawHtmlBuf.toString('utf8');
      const banRe = /\b(suit|tuxedo|blazer|necktie|coach|manager|president|uefa|press\s*conference|gala|ceremony|statue|cartoon|toy|alamy|getty)\b/i;
      for (const m of html.matchAll(/m="(\{[^"]+\})"/g)) {
        try {
          const item = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
          const txt = `${item.t || ''} ${item.murl || ''}`;
          if (banRe.test(txt)) continue;
          if (item.turl && !urls.includes(item.turl)) urls.push(String(item.turl));
          if (urls.length >= 6) break;
        } catch {}
      }
    }
  } catch {}

  return urls.slice(0, 6);
}

export async function rebuildSinglePlayerAvatar(
  playerId: number,
  opts?: { reasonHint?: string }
): Promise<{ success: boolean; status: AvatarAuditStatus; reason?: string }> {
  const db = getDb();
  const row = db.prepare('SELECT * FROM players_catalog WHERE id = ?').get(playerId) as any;
  if (!row) {
    return { success: false, status: 'PENDING', reason: 'Player not found' };
  }
  const player: PlayerLike = {
    id: row.id,
    canonicalName: row.canonical_name,
    englishName: row.english_name || '',
    aliases: JSON.parse(row.aliases || '[]'),
    defaultPos: row.default_pos || 'ST',
    hintTags: JSON.parse(row.hint_tags || '[]'),
    era: row.era,
    isSuperstar: Boolean(row.is_superstar),
  };

  const retryCount = (row.avatar_retry_count || 0) + 1;
  db.prepare('UPDATE players_catalog SET avatar_retry_count = ? WHERE id = ?').run(retryCount, playerId);

  const candidates = await fetchCandidateUrls(player);
  const targetOutPath = path.resolve('public/avatars/players', `${playerId}.webp`);

  for (const url of candidates) {
    try {
      const buf = url.startsWith('file://') ? Buffer.from((await import('node:fs')).readFileSync(url.slice(7))) : await downloadBufferWithFallback(url);
      if (!buf || buf.length < 500) continue;

      const audit = await auditPlayerAvatarBuffer(buf, player, opts);
      if (audit.status === 'APPROVED' && audit.isRealHumanPortrait && audit.isTargetFootballer && audit.isWearingMatchJersey) {
        const cropped = smartCropTo360x480Webp(buf, targetOutPath);
        if (cropped) {
          try {
            const runtimeDir = path.resolve('server/data/avatars');
            mkdirSync(runtimeDir, { recursive: true });
            copyFileSync(targetOutPath, path.join(runtimeDir, `${playerId}.webp`));
          } catch {}
          const webUrl = `/avatars/players/${playerId}.webp`;
          db.prepare("UPDATE players_catalog SET avatar_url = ?, avatar_status = 'APPROVED', avatar_audit_reason = ? WHERE id = ?").run(webUrl, audit.reason, playerId);
          invalidateCatalogCache();
          broadcastState();
          return { success: true, status: 'APPROVED', reason: audit.reason };
        }
      }
    } catch {}
  }

  if (retryCount >= 3 || candidates.length === 0) {
    db.prepare("UPDATE players_catalog SET avatar_url = NULL, avatar_status = 'FALLBACK_SILHOUETTE', avatar_audit_reason = '未找到符合标准的真实比赛球衣肖像，已降级为官方球衣剪影' WHERE id = ?").run(playerId);
    invalidateCatalogCache();
    broadcastState();
    return { success: false, status: 'FALLBACK_SILHOUETTE', reason: '未找到符合标准的真实比赛球衣肖像，已降级为官方球衣剪影' };
  }

  db.prepare("UPDATE players_catalog SET avatar_status = 'REJECTED_WEARING_SUIT', avatar_audit_reason = '重抓候选图未通过比赛球衣AI复审' WHERE id = ?").run(playerId);
  invalidateCatalogCache();
  broadcastState();
  return { success: false, status: 'REJECTED_WEARING_SUIT', reason: '重抓候选图未通过比赛球衣AI复审' };
}
