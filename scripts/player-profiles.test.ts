import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SquadPlayer } from '../shared/types.js';
import {
  getPlayerProfile,
  getPlayerRoleFit,
  setPlayerProfileOverrides,
  getPlayerProfileOverrides,
} from '../server/services/playerProfiles.js';

function makePlayer(partial: Partial<SquadPlayer>): SquadPlayer {
  return {
    slotIndex: 0,
    canonicalName: '测试球员',
    drawnTag: '测试',
    isSuperstar: false,
    attackGridId: 'R0_C2',
    defenseGridId: 'R0_C2',
    positionLabel: 'ST',
    primaryPosition: 'ST',
    ...partial,
  };
}

describe('Player Profiles Service', () => {
  it('covers Neuer and CF with distinct abilities and low outfield GK', () => {
    const neuer = getPlayerProfile(makePlayer({ canonicalName: '诺伊尔', primaryPosition: 'GK', positionLabel: 'GK' }));
    const haaland = getPlayerProfile(makePlayer({ canonicalName: '哈兰德', primaryPosition: 'ST', positionLabel: 'ST' }));
    assert.equal(neuer.source, 'CURATED');
    assert.equal(haaland.source, 'CURATED');
    assert.ok(neuer.abilities.goalkeeping >= 90 && neuer.abilities.finishing < 40);
    assert.ok(haaland.abilities.finishing >= 90 && haaland.abilities.goalkeeping <= 25);
    assert.notDeepEqual(neuer.abilities, haaland.abilities);
  });
  it('covers at least 30 curated players and standard names/aliases', () => {
    const names = [
      '诺伊尔', '布冯', '卡西利亚斯', '库尔图瓦', '梅西', '克里斯蒂亚诺·罗纳尔多',
      '罗纳尔多', '姆巴佩', '哈兰德', '莱万多夫斯基', '齐达内', '哈维',
      '伊涅斯塔', '莫德里奇', '德布劳内', '坎特', '罗德里', '马尔蒂尼',
      '拉莫斯', '范戴克', '贝利', '马拉多纳', '克鲁伊夫', '贝肯鲍尔',
      '雅辛', '罗纳尔迪尼奥', '内马尔', '本泽马', '苏亚雷斯', '亨利',
      '卡卡', '皮尔洛', '卡福', '罗伯托·卡洛斯', '布斯克茨', '克罗斯'
    ];
    assert.ok(names.length >= 30);
    for (const name of names) {
      assert.equal(getPlayerProfile(makePlayer({ canonicalName: name })).source, 'CURATED', name);
    }
    const cr7Alias = getPlayerProfile(makePlayer({ canonicalName: 'C罗' }));
    const cr7Std = getPlayerProfile(makePlayer({ canonicalName: '克里斯蒂亚诺·罗纳尔多' }));
    assert.equal(cr7Alias.source, 'CURATED');
    assert.deepEqual(cr7Alias.abilities, cr7Std.abilities);

    const lewyAlias = getPlayerProfile(makePlayer({ canonicalName: '莱万' }));
    const lewyStd = getPlayerProfile(makePlayer({ canonicalName: '莱万多夫斯基' }));
    assert.equal(lewyAlias.source, 'CURATED');
    assert.deepEqual(lewyAlias.abilities, lewyStd.abilities);
  });

  it('covers newly added legendary defenders, DMs, GKs and aliases', () => {
    const newCuratedNames = [
      '巴雷西', '内斯塔', '卡纳瓦罗', '亚普·斯塔姆', '普约尔', '约翰·特里',
      '里奥·费迪南德', '内马尼亚·维迪奇', '蒂亚戈·席尔瓦', '文森特·孔帕尼',
      '佩佩', '基耶利尼', '博努奇', '德塞利', '皮克', '戈丁',
      '罗纳德·科曼', '卢西奥', '鲁本·迪亚斯', '利利安·图拉姆', '菲利普·拉姆',
      '丹尼·阿尔维斯', '马塞洛', '阿什利·科尔', '萨内蒂', '卡瓦哈尔',
      '里杰卡尔德', '马特乌斯', '帕特里克·维埃拉', '克劳德·马克莱莱', '卡塞米罗',
      '古利特', '彼得·切赫', '彼得·舒梅切尔',
    ];
    for (const name of newCuratedNames) {
      const p = getPlayerProfile(makePlayer({ canonicalName: name }));
      assert.equal(p.source, 'CURATED', name);
    }

    // Specific ability checks for legendary defenders, GKs and all-rounders
    const baresi = getPlayerProfile(makePlayer({ canonicalName: '巴雷西' }));
    assert.equal(baresi.primaryPosition, 'CB');
    assert.equal(baresi.abilities.defending, 97);
    const cech = getPlayerProfile(makePlayer({ canonicalName: '彼得·切赫' }));
    assert.equal(cech.primaryPosition, 'GK');
    assert.equal(cech.abilities.goalkeeping, 95);
    const gullit = getPlayerProfile(makePlayer({ canonicalName: '古利特' }));
    assert.equal(gullit.primaryPosition, 'CAM');
    assert.equal(gullit.abilities.physical, 94);

    // Verify all 12 new aliases
    const aliasPairs: [string, string][] = [
      ['斯塔姆', '亚普·斯塔姆'],
      ['特里', '约翰·特里'],
      ['费迪南德', '里奥·费迪南德'],
      ['维迪奇', '内马尼亚·维迪奇'],
      ['孔帕尼', '文森特·孔帕尼'],
      ['图拉姆', '利利安·图拉姆'],
      ['拉姆', '菲利普·拉姆'],
      ['阿尔维斯', '丹尼·阿尔维斯'],
      ['维埃拉', '帕特里克·维埃拉'],
      ['马克莱莱', '克劳德·马克莱莱'],
      ['切赫', '彼得·切赫'],
      ['舒梅切尔', '彼得·舒梅切尔'],
    ];
    for (const [alias, canonical] of aliasPairs) {
      const aliasProfile = getPlayerProfile(makePlayer({ canonicalName: alias }));
      const canonicalProfile = getPlayerProfile(makePlayer({ canonicalName: canonical }));
      assert.equal(aliasProfile.source, 'CURATED', alias);
      assert.deepEqual(aliasProfile.abilities, canonicalProfile.abilities, alias);
    }

    // Maldini primary LB, secondary CB/LCB, and LB proficiency > RB
    const maldini = getPlayerProfile(makePlayer({ canonicalName: '马尔蒂尼' }));
    assert.equal(maldini.primaryPosition, 'LB');
    assert.deepEqual(maldini.secondaryPositions, ['CB', 'LCB']);
    const maldiniLB = makePlayer({ canonicalName: '马尔蒂尼', defenseGridId: 'R4_C0' });
    const maldiniRB = makePlayer({ canonicalName: '马尔蒂尼', defenseGridId: 'R4_C4' });
    assert.ok(getPlayerRoleFit(maldiniLB, 'defense') > getPlayerRoleFit(maldiniRB, 'defense'));
  });

  it('ensures superstar flag does not alter abilities', () => {
    const p1 = makePlayer({ canonicalName: '梅西', isSuperstar: true });
    const p2 = makePlayer({ canonicalName: '梅西', isSuperstar: false });
    assert.deepEqual(getPlayerProfile(p1).abilities, getPlayerProfile(p2).abilities);
    const c1 = makePlayer({ canonicalName: '新秀A', isSuperstar: true, primaryPosition: 'CM' });
    const c2 = makePlayer({ canonicalName: '新秀A', isSuperstar: false, primaryPosition: 'CM' });
    assert.deepEqual(getPlayerProfile(c1).abilities, getPlayerProfile(c2).abilities);
  });

  it('generates TEMPLATE profile with valid secondaryPositions and fallback', () => {
    const tmpl = getPlayerProfile(makePlayer({ canonicalName: '自定义球员', primaryPosition: 'ST' }));
    assert.equal(tmpl.source, 'TEMPLATE');
    assert.equal(tmpl.primaryPosition, 'ST');
    assert.ok(Array.isArray(tmpl.secondaryPositions) && tmpl.secondaryPositions.length > 0);

    const fallback = getPlayerProfile(makePlayer({ canonicalName: '未知位置', primaryPosition: 'INVALID' }));
    assert.equal(fallback.source, 'TEMPLATE');
    assert.equal(fallback.primaryPosition, 'CM');
  });

  it('safely handles special names like constructor, toString, __proto__ as TEMPLATE', () => {
    for (const special of ['constructor', 'toString', '__proto__', 'valueOf']) {
      const p = getPlayerProfile(makePlayer({ canonicalName: special, primaryPosition: 'ST' }));
      assert.equal(p.source, 'TEMPLATE');
      assert.equal(p.name, special);
      assert.equal(p.primaryPosition, 'ST');
    }
  });

  it('evaluates roleFit with GK penalty and secondary position bonus', () => {
    const neuerGK = makePlayer({ canonicalName: '诺伊尔', attackGridId: 'R0_C2', defenseGridId: 'GK' });
    assert.equal(getPlayerRoleFit(neuerGK, 'defense'), 1.0);
    const neuerST = getPlayerRoleFit(neuerGK, 'attack');
    assert.ok(neuerST >= 0.2 && neuerST <= 0.3);

    const haalandGK = makePlayer({ canonicalName: '哈兰德', defenseGridId: 'GK' });
    const hFit = getPlayerRoleFit(haalandGK, 'defense');
    assert.ok(hFit >= 0.12 && hFit <= 0.18);

    const maldiniCB = makePlayer({ canonicalName: '马尔蒂尼', defenseGridId: 'R4_C2' });
    assert.ok(getPlayerRoleFit(maldiniCB, 'defense') >= 0.85);
  });

  it('does not invent opposite-side secondary positions for template players', () => {
    const leftBack = makePlayer({ canonicalName: 'Unknown LB', primaryPosition: 'LB', defenseGridId: 'R3_C4' });
    const leftWing = makePlayer({ canonicalName: 'Unknown LW', primaryPosition: 'LW', attackGridId: 'R0_C4' });
    assert.equal(getPlayerProfile(leftBack).secondaryPositions.includes('RWB'), false);
    assert.equal(getPlayerProfile(leftWing).secondaryPositions.includes('RW'), false);
    assert.ok(getPlayerRoleFit(leftBack, 'defense') < 0.9);
    assert.ok(getPlayerRoleFit(leftWing, 'attack') < 0.9);
  });

  it('handles overrides atomically and safely', () => {
    setPlayerProfileOverrides({});
    assert.deepEqual(getPlayerProfileOverrides(), {});
    const valid = {
      '测试球员': {
        primaryPosition: 'CAM',
        secondaryPositions: ['CM'],
        abilities: {
          finishing: 88, creation: 92, dribbling: 90, passing: 94,
          defending: 60, physical: 70, pace: 85, stamina: 80,
          goalkeeping: 12, penalties: 86,
        },
      },
    };
    setPlayerProfileOverrides(valid);
    const prof = getPlayerProfile(makePlayer({ canonicalName: '测试球员' }));
    assert.equal(prof.source, 'OVERRIDE');
    assert.equal(prof.abilities.passing, 94);

    const current = getPlayerProfileOverrides();
    current['测试球员'].abilities.passing = 10;
    assert.equal(getPlayerProfile(makePlayer({ canonicalName: '测试球员' })).abilities.passing, 94);

    assert.throws(() => setPlayerProfileOverrides({ '': valid['测试球员'] }));
    assert.throws(() => setPlayerProfileOverrides({ '__proto__': valid['测试球员'] }));
    assert.throws(() => setPlayerProfileOverrides({ ' __proto__ ': valid['测试球员'] }));
    assert.throws(() => setPlayerProfileOverrides({ 'constructor': valid['测试球员'] }));
    assert.throws(() => setPlayerProfileOverrides(JSON.parse('{"__proto__": {"primaryPosition":"ST","secondaryPositions":[],"abilities":{"finishing":50,"creation":50,"dribbling":50,"passing":50,"defending":50,"physical":50,"pace":50,"stamina":50,"goalkeeping":50,"penalties":50}}}')));
    assert.throws(() => setPlayerProfileOverrides(Object.create({ polluted: 1 })));
    assert.throws(() => setPlayerProfileOverrides({ '测试': { ...valid['测试球员'], primaryPosition: 'UNKNOWN' } }));
    assert.throws(() => setPlayerProfileOverrides({ '测试': { ...valid['测试球员'], abilities: { ...valid['测试球员'].abilities, passing: 100 } } }));
    assert.throws(() => setPlayerProfileOverrides({ '测试': { ...valid['测试球员'], abilities: { ...valid['测试球员'].abilities, passing: NaN } } }));

    assert.equal(getPlayerProfile(makePlayer({ canonicalName: '测试球员' })).abilities.passing, 94);

    // Specific alias override separation test
    setPlayerProfileOverrides({
      'C罗': { ...valid['测试球员'], abilities: { ...valid['测试球员'].abilities, finishing: 88 } },
      '克里斯蒂亚诺·罗纳尔多': { ...valid['测试球员'], abilities: { ...valid['测试球员'].abilities, finishing: 95 } },
    });
    assert.equal(getPlayerProfile(makePlayer({ canonicalName: 'C罗' })).abilities.finishing, 88);
    assert.equal(getPlayerProfile(makePlayer({ canonicalName: '克里斯蒂亚诺·罗纳尔多' })).abilities.finishing, 95);

    setPlayerProfileOverrides({});
    assert.equal(getPlayerProfile(makePlayer({ canonicalName: '测试球员', primaryPosition: 'ST' })).source, 'TEMPLATE');
  });
});
