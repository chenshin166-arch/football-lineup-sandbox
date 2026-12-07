import { z } from 'zod';
import type { PitchGridId, SquadPlayer } from '../../shared/types.js';
import { evaluatePositionProficiency, PITCH_GRID_MAP } from '../../shared/types.js';

export interface PlayerAbilities {
  finishing: number;
  creation: number;
  dribbling: number;
  passing: number;
  defending: number;
  physical: number;
  pace: number;
  stamina: number;
  goalkeeping: number;
  penalties: number;
}

export interface PlayerAbilityProfile {
  name: string;
  primaryPosition: string;
  secondaryPositions: string[];
  abilities: PlayerAbilities;
  source: 'CURATED' | 'TEMPLATE' | 'OVERRIDE';
}

export const VALID_POSITIONS = new Set<string>([
  'GK', 'ST', 'CF', 'LW', 'RW', 'LF', 'RF', 'CAM', 'LAM', 'RAM',
  'SS_L', 'SS_R', 'CM', 'LCM', 'RCM', 'LM', 'RM', 'CDM', 'LDM', 'RDM',
  'LWB', 'RWB', 'LB', 'RB', 'CB', 'LCB', 'RCB',
]);

const abilityValueSchema = z.number().refine((n) => Number.isFinite(n) && n >= 1 && n <= 99, {
  message: 'Ability score must be a finite number between 1 and 99',
});

export const playerAbilitiesSchema = z.object({
  finishing: abilityValueSchema,
  creation: abilityValueSchema,
  dribbling: abilityValueSchema,
  passing: abilityValueSchema,
  defending: abilityValueSchema,
  physical: abilityValueSchema,
  pace: abilityValueSchema,
  stamina: abilityValueSchema,
  goalkeeping: abilityValueSchema,
  penalties: abilityValueSchema,
});

export const overrideProfileSchema = z.object({
  primaryPosition: z.string().refine((p) => VALID_POSITIONS.has(p.trim().toUpperCase()), {
    message: 'Unknown position code',
  }),
  secondaryPositions: z.array(
    z.string().refine((p) => VALID_POSITIONS.has(p.trim().toUpperCase()), {
      message: 'Unknown secondary position code',
    })
  ).default([]),
  abilities: playerAbilitiesSchema,
});

type OverridesMap = Record<string, {
  primaryPosition: string;
  secondaryPositions: string[];
  abilities: PlayerAbilities;
}>;

let memoryOverrides: OverridesMap = {};
const profileCache = new Map<string, PlayerAbilityProfile>();

export function getPlayerProfileOverrides(): OverridesMap {
  return JSON.parse(JSON.stringify(memoryOverrides));
}

export function setPlayerProfileOverrides(raw: unknown): void {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Overrides must be an object');
  }
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error('Overrides must be a plain object or null-prototype object');
  }
  if (Object.prototype.hasOwnProperty.call(raw, '__proto__')) {
    throw new Error('Illegal prototype pollution key: __proto__');
  }
  const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
  const keys = Object.getOwnPropertyNames(raw);
  const validated: OverridesMap = Object.create(null);
  for (const key of keys) {
    const trimmed = key.trim();
    if (!trimmed) throw new Error('Override player name cannot be empty');
    const lower = trimmed.toLowerCase();
    if (forbidden.has(lower) || forbidden.has(key.toLowerCase())) {
      throw new Error('Illegal prototype pollution key: ' + key);
    }
    const item = (raw as Record<string, unknown>)[key];
    const parsed = overrideProfileSchema.parse(item);
    Object.defineProperty(validated, trimmed, {
      value: {
        primaryPosition: parsed.primaryPosition.trim().toUpperCase(),
        secondaryPositions: parsed.secondaryPositions.map((p) => p.trim().toUpperCase()),
        abilities: { ...parsed.abilities },
      },
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  memoryOverrides = validated;
  profileCache.clear();
}

function mkAb(fi: number, cr: number, dr: number, pa: number, de: number, ph: number, pc: number, st: number, gk: number, pe: number): PlayerAbilities {
  return { finishing: fi, creation: cr, dribbling: dr, passing: pa, defending: de, physical: ph, pace: pc, stamina: st, goalkeeping: gk, penalties: pe };
}

// Game estimated peak abilities for sandbox match simulation; no external authoritative data source
const TEMPLATE_DEFS: Record<string, { secondaryPositions: string[]; abilities: PlayerAbilities }> = {
  GK: { secondaryPositions: [], abilities: mkAb(15, 35, 30, 65, 35, 75, 50, 65, 80, 25) },
  CB: { secondaryPositions: ['LCB', 'RCB', 'CDM'], abilities: mkAb(35, 50, 55, 66, 82, 82, 68, 78, 18, 45) },
  FB: { secondaryPositions: ['LWB', 'RWB', 'LM', 'RM'], abilities: mkAb(52, 68, 72, 72, 76, 72, 82, 84, 15, 55) },
  DM: { secondaryPositions: ['LDM', 'RDM', 'CDM', 'CM'], abilities: mkAb(55, 70, 70, 78, 80, 78, 70, 84, 18, 60) },
  CM: { secondaryPositions: ['LCM', 'RCM', 'CAM', 'CDM'], abilities: mkAb(65, 78, 75, 80, 68, 72, 72, 82, 16, 68) },
  AM: { secondaryPositions: ['CM', 'SS_L', 'SS_R'], abilities: mkAb(74, 82, 82, 80, 48, 65, 76, 74, 15, 75) },
  WG: { secondaryPositions: ['LM', 'RM', 'LW', 'RW'], abilities: mkAb(76, 78, 84, 75, 42, 65, 85, 76, 15, 74) },
  FW: { secondaryPositions: ['CF', 'ST', 'SS_L', 'SS_R'], abilities: mkAb(84, 70, 76, 68, 40, 80, 80, 76, 15, 80) },
};

const POSITION_TO_GROUP: Record<string, string> = {
  GK: 'GK',
  CB: 'CB', LCB: 'CB', RCB: 'CB',
  LB: 'FB', RB: 'FB', LWB: 'FB', RWB: 'FB',
  CDM: 'DM', LDM: 'DM', RDM: 'DM',
  CM: 'CM', LCM: 'CM', RCM: 'CM',
  CAM: 'AM', LAM: 'AM', RAM: 'AM',
  LW: 'WG', RW: 'WG', LM: 'WG', RM: 'WG',
  ST: 'FW', CF: 'FW', LF: 'FW', RF: 'FW', SS_L: 'FW', SS_R: 'FW',
};

const TEMPLATE_SIDE_POSITIONS: Record<string, string[]> = {
  LB: ['LWB', 'LM'], RB: ['RWB', 'RM'], LWB: ['LB', 'LM'], RWB: ['RB', 'RM'],
  LW: ['LM', 'LF'], RW: ['RM', 'RF'], LM: ['LW', 'LWB'], RM: ['RW', 'RWB'],
  LAM: ['LW', 'LCM', 'SS_L'], RAM: ['RW', 'RCM', 'SS_R'],
  LF: ['LW', 'SS_L', 'ST'], RF: ['RW', 'SS_R', 'ST'],
  SS_L: ['LF', 'LAM', 'CAM'], SS_R: ['RF', 'RAM', 'CAM'],
};

const CURATED_PLAYERS: Record<string, { primaryPosition: string; secondaryPositions: string[]; abilities: PlayerAbilities }> = {
  '诺伊尔': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(20, 45, 50, 78, 45, 88, 62, 75, 96, 40) },
  '布冯': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(15, 30, 32, 68, 40, 86, 55, 72, 97, 35) },
  '卡西利亚斯': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(18, 35, 36, 70, 38, 78, 65, 74, 96, 38) },
  '库尔图瓦': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(14, 30, 28, 66, 36, 88, 52, 70, 95, 30) },
  '雅辛': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(15, 35, 35, 72, 42, 90, 60, 76, 98, 42) },
  '梅西': { primaryPosition: 'RW', secondaryPositions: ['CF', 'CAM', 'SS_R'], abilities: mkAb(97, 98, 99, 97, 38, 68, 92, 80, 12, 92) },
  '克里斯蒂亚诺·罗纳尔多': { primaryPosition: 'ST', secondaryPositions: ['LW', 'CF'], abilities: mkAb(98, 85, 92, 82, 42, 92, 93, 88, 12, 96) },
  '罗纳尔多': { primaryPosition: 'ST', secondaryPositions: ['CF', 'SS_L'], abilities: mkAb(98, 86, 98, 80, 36, 88, 96, 78, 12, 90) },
  '姆巴佩': { primaryPosition: 'LW', secondaryPositions: ['ST', 'RW'], abilities: mkAb(94, 84, 93, 82, 38, 78, 97, 85, 12, 85) },
  '哈兰德': { primaryPosition: 'ST', secondaryPositions: ['CF'], abilities: mkAb(96, 72, 80, 70, 45, 95, 92, 84, 12, 88) },
  '莱万多夫斯基': { primaryPosition: 'ST', secondaryPositions: ['CF'], abilities: mkAb(96, 80, 86, 78, 44, 88, 82, 85, 12, 94) },
  '齐达内': { primaryPosition: 'CAM', secondaryPositions: ['CM', 'LCM'], abilities: mkAb(88, 98, 97, 97, 65, 85, 80, 84, 12, 92) },
  '哈维': { primaryPosition: 'RCM', secondaryPositions: ['CM', 'LCM'], abilities: mkAb(75, 98, 90, 99, 72, 68, 75, 88, 12, 84) },
  '伊涅斯塔': { primaryPosition: 'LCM', secondaryPositions: ['CM', 'CAM', 'LW'], abilities: mkAb(80, 97, 98, 96, 68, 65, 84, 86, 12, 82) },
  '莫德里奇': { primaryPosition: 'RCM', secondaryPositions: ['CM', 'CAM'], abilities: mkAb(80, 96, 92, 96, 74, 70, 80, 92, 12, 86) },
  '德布劳内': { primaryPosition: 'RCM', secondaryPositions: ['CAM', 'RAM'], abilities: mkAb(86, 98, 88, 98, 68, 78, 78, 88, 12, 88) },
  '坎特': { primaryPosition: 'RDM', secondaryPositions: ['CDM', 'CM'], abilities: mkAb(62, 75, 78, 82, 96, 86, 84, 99, 12, 65) },
  '罗德里': { primaryPosition: 'CDM', secondaryPositions: ['LDM', 'RDM', 'CM'], abilities: mkAb(78, 88, 82, 92, 94, 88, 74, 92, 12, 82) },
  '马尔蒂尼': { primaryPosition: 'LB', secondaryPositions: ['CB', 'LCB'], abilities: mkAb(55, 76, 78, 82, 97, 85, 86, 88, 12, 70) },
  '拉莫斯': { primaryPosition: 'RCB', secondaryPositions: ['CB', 'RB'], abilities: mkAb(72, 70, 68, 78, 94, 92, 80, 88, 12, 90) },
  '范戴克': { primaryPosition: 'LCB', secondaryPositions: ['CB'], abilities: mkAb(50, 68, 70, 80, 96, 94, 80, 85, 12, 72) },
  '贝肯鲍尔': { primaryPosition: 'CB', secondaryPositions: ['CDM', 'CM'], abilities: mkAb(68, 92, 84, 92, 95, 84, 82, 90, 12, 82) },
  '贝利': { primaryPosition: 'CF', secondaryPositions: ['ST', 'CAM'], abilities: mkAb(98, 94, 96, 90, 48, 82, 94, 88, 12, 92) },
  '马拉多纳': { primaryPosition: 'CAM', secondaryPositions: ['CF', 'RW'], abilities: mkAb(92, 98, 99, 96, 42, 75, 90, 82, 12, 92) },
  '克鲁伊夫': { primaryPosition: 'CF', secondaryPositions: ['CAM', 'LW'], abilities: mkAb(92, 96, 96, 94, 45, 76, 90, 85, 12, 88) },
  '罗纳尔迪尼奥': { primaryPosition: 'LW', secondaryPositions: ['CAM', 'SS_L'], abilities: mkAb(88, 96, 98, 92, 38, 74, 90, 80, 12, 90) },
  '内马尔': { primaryPosition: 'LW', secondaryPositions: ['CAM', 'SS_L'], abilities: mkAb(88, 92, 96, 88, 36, 68, 92, 78, 12, 88) },
  '本泽马': { primaryPosition: 'ST', secondaryPositions: ['CF', 'CAM'], abilities: mkAb(93, 88, 88, 85, 42, 82, 82, 82, 12, 88) },
  '苏亚雷斯': { primaryPosition: 'ST', secondaryPositions: ['CF', 'LF'], abilities: mkAb(95, 84, 88, 80, 48, 88, 84, 86, 12, 88) },
  '亨利': { primaryPosition: 'LW', secondaryPositions: ['ST', 'LF'], abilities: mkAb(94, 86, 92, 84, 38, 80, 95, 82, 12, 88) },
  '卡卡': { primaryPosition: 'CAM', secondaryPositions: ['SS_L', 'CM'], abilities: mkAb(88, 92, 94, 88, 48, 78, 93, 82, 12, 84) },
  '皮尔洛': { primaryPosition: 'CDM', secondaryPositions: ['CM', 'LCM'], abilities: mkAb(74, 98, 86, 99, 65, 68, 68, 80, 12, 92) },
  '卡福': { primaryPosition: 'RB', secondaryPositions: ['RWB', 'RM'], abilities: mkAb(62, 80, 82, 82, 88, 84, 90, 98, 12, 70) },
  '罗伯托·卡洛斯': { primaryPosition: 'LB', secondaryPositions: ['LWB', 'LM'], abilities: mkAb(80, 80, 84, 84, 85, 88, 94, 94, 12, 88) },
  '布斯克茨': { primaryPosition: 'CDM', secondaryPositions: ['CM'], abilities: mkAb(60, 90, 86, 94, 88, 78, 58, 82, 12, 72) },
  '克罗斯': { primaryPosition: 'LCM', secondaryPositions: ['CM', 'CDM'], abilities: mkAb(78, 96, 84, 98, 70, 72, 65, 84, 12, 88) },
  '巴雷西': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'RCB', 'CDM'], abilities: mkAb(48, 78, 74, 86, 97, 86, 82, 88, 12, 75) },
  '内斯塔': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'RCB'], abilities: mkAb(45, 72, 75, 82, 97, 88, 85, 85, 12, 68) },
  '卡纳瓦罗': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'RB'], abilities: mkAb(45, 68, 72, 78, 96, 90, 86, 88, 12, 65) },
  '亚普·斯塔姆': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'RB'], abilities: mkAb(50, 62, 65, 74, 94, 96, 82, 86, 12, 65) },
  '普约尔': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'RB', 'LB'], abilities: mkAb(55, 68, 68, 78, 95, 92, 82, 92, 12, 65) },
  '约翰·特里': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'RCB'], abilities: mkAb(65, 66, 64, 78, 94, 93, 75, 88, 12, 75) },
  '里奥·费迪南德': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'CDM'], abilities: mkAb(52, 72, 76, 84, 94, 90, 84, 86, 12, 68) },
  '内马尼亚·维迪奇': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB'], abilities: mkAb(58, 60, 62, 72, 94, 95, 76, 86, 12, 68) },
  '蒂亚戈·席尔瓦': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'RCB', 'CDM'], abilities: mkAb(55, 74, 74, 86, 94, 86, 80, 85, 12, 76) },
  '文森特·孔帕尼': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'CDM'], abilities: mkAb(60, 68, 70, 80, 93, 93, 78, 84, 12, 70) },
  '佩佩': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'CDM'], abilities: mkAb(52, 64, 66, 76, 93, 93, 84, 88, 12, 65) },
  '基耶利尼': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'LB'], abilities: mkAb(48, 62, 64, 75, 94, 92, 78, 88, 12, 60) },
  '博努奇': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'CDM'], abilities: mkAb(55, 78, 72, 88, 91, 86, 74, 85, 12, 82) },
  '德塞利': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB', 'CDM'], abilities: mkAb(55, 68, 70, 78, 94, 95, 84, 90, 12, 66) },
  '皮克': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB'], abilities: mkAb(64, 74, 72, 85, 91, 88, 75, 84, 12, 74) },
  '戈丁': { primaryPosition: 'CB', secondaryPositions: ['LCB', 'RCB'], abilities: mkAb(62, 64, 64, 76, 93, 91, 76, 88, 12, 68) },
  '罗纳德·科曼': { primaryPosition: 'CB', secondaryPositions: ['CDM', 'CM'], abilities: mkAb(86, 84, 78, 90, 90, 86, 74, 86, 12, 95) },
  '卢西奥': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB'], abilities: mkAb(66, 70, 76, 78, 92, 92, 82, 88, 12, 70) },
  '鲁本·迪亚斯': { primaryPosition: 'CB', secondaryPositions: ['RCB', 'LCB'], abilities: mkAb(48, 68, 68, 82, 91, 90, 76, 86, 12, 65) },
  '利利安·图拉姆': { primaryPosition: 'RB', secondaryPositions: ['CB', 'RCB', 'RWB'], abilities: mkAb(52, 74, 76, 80, 95, 90, 88, 92, 12, 66) },
  '菲利普·拉姆': { primaryPosition: 'RB', secondaryPositions: ['LB', 'CDM', 'RWB', 'LWB'], abilities: mkAb(58, 86, 85, 90, 92, 76, 86, 94, 12, 76) },
  '丹尼·阿尔维斯': { primaryPosition: 'RB', secondaryPositions: ['RWB', 'RM', 'RW'], abilities: mkAb(74, 88, 88, 88, 85, 80, 90, 94, 12, 78) },
  '马塞洛': { primaryPosition: 'LB', secondaryPositions: ['LWB', 'LM', 'LW'], abilities: mkAb(74, 88, 92, 88, 82, 78, 88, 88, 12, 78) },
  '阿什利·科尔': { primaryPosition: 'LB', secondaryPositions: ['LWB', 'LM'], abilities: mkAb(56, 78, 80, 82, 92, 82, 90, 92, 12, 72) },
  '萨内蒂': { primaryPosition: 'RB', secondaryPositions: ['LB', 'CDM', 'RM', 'RWB'], abilities: mkAb(62, 80, 84, 85, 92, 88, 88, 97, 12, 74) },
  '卡瓦哈尔': { primaryPosition: 'RB', secondaryPositions: ['RWB'], abilities: mkAb(62, 78, 78, 82, 89, 85, 85, 92, 12, 70) },
  '里杰卡尔德': { primaryPosition: 'CDM', secondaryPositions: ['CB', 'CM', 'LDM', 'RDM'], abilities: mkAb(74, 82, 80, 88, 94, 92, 82, 92, 12, 78) },
  '马特乌斯': { primaryPosition: 'CM', secondaryPositions: ['CDM', 'CAM', 'CB', 'LCM', 'RCM'], abilities: mkAb(86, 88, 85, 90, 92, 90, 86, 96, 12, 90) },
  '帕特里克·维埃拉': { primaryPosition: 'CDM', secondaryPositions: ['CM', 'LDM', 'RDM'], abilities: mkAb(72, 80, 82, 86, 93, 95, 84, 94, 12, 76) },
  '克劳德·马克莱莱': { primaryPosition: 'CDM', secondaryPositions: ['LDM', 'RDM', 'CM'], abilities: mkAb(50, 74, 76, 84, 95, 86, 82, 95, 12, 62) },
  '卡塞米罗': { primaryPosition: 'CDM', secondaryPositions: ['LDM', 'RDM', 'CB'], abilities: mkAb(72, 74, 70, 82, 92, 92, 74, 90, 12, 74) },
  '古利特': { primaryPosition: 'CAM', secondaryPositions: ['CF', 'CM', 'ST', 'CDM', 'RW'], abilities: mkAb(90, 90, 90, 88, 82, 94, 90, 92, 12, 86) },
  '彼得·切赫': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(15, 32, 30, 68, 38, 88, 56, 72, 95, 35) },
  '彼得·舒梅切尔': { primaryPosition: 'GK', secondaryPositions: [], abilities: mkAb(22, 36, 34, 70, 42, 92, 60, 75, 96, 38) },
};

const ALIAS_MAP: Record<string, string> = {
  'C罗': '克里斯蒂亚诺·罗纳尔多',
  'CR7': '克里斯蒂亚诺·罗纳尔多',
  'Cristiano Ronaldo': '克里斯蒂亚诺·罗纳尔多',
  '大罗': '罗纳尔多',
  '肥罗': '罗纳尔多',
  '外星人': '罗纳尔多',
  '小罗': '罗纳尔迪尼奥',
  'Ronaldinho': '罗纳尔迪尼奥',
  '莱万': '莱万多夫斯基',
  'Lewandowski': '莱万多夫斯基',
  'Messi': '梅西',
  '水爷': '拉莫斯',
  '丁丁': '德布劳内',
  '魔笛': '莫德里奇',
  '齐祖': '齐达内',
  '小白': '伊涅斯塔',
  'VVD': '范戴克',
  '裤袜': '库尔图瓦',
  '小新': '诺伊尔',
  '斯塔姆': '亚普·斯塔姆',
  '特里': '约翰·特里',
  '费迪南德': '里奥·费迪南德',
  '维迪奇': '内马尼亚·维迪奇',
  '孔帕尼': '文森特·孔帕尼',
  '图拉姆': '利利安·图拉姆',
  '拉姆': '菲利普·拉姆',
  '阿尔维斯': '丹尼·阿尔维斯',
  '维埃拉': '帕特里克·维埃拉',
  '马克莱莱': '克劳德·马克莱莱',
  '切赫': '彼得·切赫',
  '舒梅切尔': '彼得·舒梅切尔',
};

export function getPlayerProfile(player: SquadPlayer): PlayerAbilityProfile {
  const rawName = (player.canonicalName || '').trim();
  const canonicalName = Object.hasOwn(ALIAS_MAP, rawName) ? ALIAS_MAP[rawName] : rawName;
  const rawPos = (player.primaryPosition || player.positionLabel || 'CM').trim().toUpperCase();
  const validPos = VALID_POSITIONS.has(rawPos) ? rawPos : 'CM';

  const cacheKey = `${rawName}::${validPos}`;
  const cached = profileCache.get(cacheKey);
  if (cached) {
    return JSON.parse(JSON.stringify(cached));
  }

  let profile: PlayerAbilityProfile;
  const override = Object.hasOwn(memoryOverrides, rawName)
    ? memoryOverrides[rawName]
    : (Object.hasOwn(memoryOverrides, canonicalName) ? memoryOverrides[canonicalName] : undefined);

  if (override) {
    profile = {
      name: rawName,
      primaryPosition: override.primaryPosition,
      secondaryPositions: [...override.secondaryPositions],
      abilities: { ...override.abilities },
      source: 'OVERRIDE',
    };
  } else if (Object.hasOwn(CURATED_PLAYERS, canonicalName)) {
    const curated = CURATED_PLAYERS[canonicalName];
    profile = {
      name: canonicalName,
      primaryPosition: curated.primaryPosition,
      secondaryPositions: [...curated.secondaryPositions],
      abilities: { ...curated.abilities },
      source: 'CURATED',
    };
  } else {
    const group = Object.hasOwn(POSITION_TO_GROUP, validPos) ? POSITION_TO_GROUP[validPos] : 'CM';
    const tmpl = Object.hasOwn(TEMPLATE_DEFS, group) ? TEMPLATE_DEFS[group] : TEMPLATE_DEFS.CM;
    profile = {
      name: rawName || 'Template Player',
      primaryPosition: validPos,
      secondaryPositions: [...(TEMPLATE_SIDE_POSITIONS[validPos] ?? tmpl.secondaryPositions)],
      abilities: { ...tmpl.abilities },
      source: 'TEMPLATE',
    };
  }

  profileCache.set(cacheKey, profile);
  return JSON.parse(JSON.stringify(profile));
}

export function getPlayerRoleFit(player: SquadPlayer, mode: 'attack' | 'defense'): number {
  const targetGridId: PitchGridId = mode === 'attack' ? player.attackGridId : player.defenseGridId;
  const profile = getPlayerProfile(player);
  const primaryPos = profile.primaryPosition;

  if (primaryPos === 'GK') {
    return targetGridId === 'GK' ? 1.0 : 0.25;
  }
  if (targetGridId === 'GK') {
    return 0.15;
  }

  const primaryProf = evaluatePositionProficiency(primaryPos, targetGridId);
  let fit = primaryProf.score / 100;

  for (const secPos of profile.secondaryPositions) {
    const secProf = evaluatePositionProficiency(secPos, targetGridId);
    if (secProf.level === 'NATURAL') {
      fit = Math.max(fit, 0.90);
    } else if (secProf.level === 'FAMILIAR') {
      fit = Math.max(fit, 0.80);
    }
  }

  return Math.max(0, Math.min(1, Number(fit.toFixed(2))));
}
