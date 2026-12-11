import { toId } from './search.mjs';

let calcPromise = null;

function injectScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(Error(`加载计算引擎失败：${src}`));
    document.head.appendChild(script);
  });
}

export async function loadSmogonCalc() {
  if (typeof window !== 'undefined' && window.calc?.Generations && window.calc?.calculate) {
    return window.calc;
  }
  if (!calcPromise) {
    calcPromise = (async () => {
      await injectScript('/vendor/smogon-calc-data.min.js');
      await injectScript('/vendor/smogon-calc.min.js');
      if (!window.calc?.Generations || !window.calc?.calculate) {
        throw Error('伤害计算引擎初始化失败，请确认已重启最新本地服务。');
      }
      return window.calc;
    })().catch(error => {
      calcPromise = null;
      throw error;
    });
  }
  return calcPromise;
}

export const TYPES_ZH = {
  Normal: '一般',
  Fire: '火',
  Water: '水',
  Grass: '草',
  Electric: '电',
  Ice: '冰',
  Fighting: '格斗',
  Poison: '毒',
  Ground: '地面',
  Flying: '飞行',
  Psychic: '超能力',
  Bug: '虫',
  Rock: '岩石',
  Ghost: '幽灵',
  Dragon: '龙',
  Dark: '恶',
  Steel: '钢',
  Fairy: '妖精',
  Stellar: '星晶'
};

export const NATURES_INFO = [
  { en: 'Hardy', zh: '勤奋', note: '无修正' },
  { en: 'Lonely', zh: '怕寂寞', note: '+Atk -Def' },
  { en: 'Brave', zh: '勇敢', note: '+Atk -Spe' },
  { en: 'Adamant', zh: '固执', note: '+Atk -SpA' },
  { en: 'Naughty', zh: '顽皮', note: '+Atk -SpD' },
  { en: 'Bold', zh: '大胆', note: '+Def -Atk' },
  { en: 'Docile', zh: '坦率', note: '无修正' },
  { en: 'Relaxed', zh: '悠闲', note: '+Def -Spe' },
  { en: 'Impish', zh: '淘气', note: '+Def -SpA' },
  { en: 'Lax', zh: '乐天', note: '+Def -SpD' },
  { en: 'Timid', zh: '胆小', note: '+Spe -Atk' },
  { en: 'Hasty', zh: '急躁', note: '+Spe -Def' },
  { en: 'Serious', zh: '认真', note: '无修正' },
  { en: 'Jolly', zh: '爽朗', note: '+Spe -SpA' },
  { en: 'Naive', zh: '天真', note: '+Spe -SpD' },
  { en: 'Modest', zh: '内敛', note: '+SpA -Atk' },
  { en: 'Mild', zh: '慢吞吞', note: '+SpA -Def' },
  { en: 'Quiet', zh: '冷静', note: '+SpA -Spe' },
  { en: 'Bashful', zh: '害羞', note: '无修正' },
  { en: 'Rash', zh: '马虎', note: '+SpA -SpD' },
  { en: 'Calm', zh: '温和', note: '+SpD -Atk' },
  { en: 'Gentle', zh: '温顺', note: '+SpD -Def' },
  { en: 'Sassy', zh: '自大', note: '+SpD -Spe' },
  { en: 'Careful', zh: '慎重', note: '+SpD -SpA' },
  { en: 'Quirky', zh: '浮躁', note: '无修正' }
];

export const STATUS_OPTIONS = [
  { value: '', label: '健康' },
  { value: 'brn', label: '灼伤 (物攻减半)' },
  { value: 'par', label: '麻痹 (速度减半)' },
  { value: 'psn', label: '中毒' },
  { value: 'tox', label: '剧毒' },
  { value: 'slp', label: '睡眠' },
  { value: 'frz', label: '冰冻' }
];

export const BENCHMARK_MODES = [
  { id: 'scarf', label: '围巾极速', short: '围巾 252+' },
  { id: 'maxPlus', label: '极速 (252+)', short: '极速 252+' },
  { id: 'max', label: '满速 (252)', short: '满速 252' },
  { id: 'zero', label: '无努 (0)', short: '无努 0' },
  { id: 'min', label: '极限低速 (0- 0IV)', short: '0速 0IV' }
];

export function genFromFormat(format) {
  if (!format) return 9;
  if (/champions|champoins/i.test(format)) return 9;
  const match = String(format).match(/^gen([1-9])/i);
  return match ? Number(match[1]) : 9;
}

export function resolveCalcSpecies(calc, genNum, entryOrName) {
  const gen = calc.Generations.get(genNum);
  const candidates = [];
  if (typeof entryOrName === 'string') {
    candidates.push(entryOrName, toId(entryOrName));
  } else if (entryOrName) {
    if (entryOrName.en) candidates.push(entryOrName.en, toId(entryOrName.en));
    if (entryOrName.id) candidates.push(entryOrName.id);
  }
  for (const key of candidates) {
    const id = calc.toID(key);
    const sp = gen.species.get(id);
    if (sp) return sp;
  }
  return null;
}

function applyStage(stat, boost) {
  const b = Math.max(-6, Math.min(6, Math.trunc(Number(boost) || 0)));
  if (b > 0) return Math.floor((stat * (2 + b)) / 2);
  if (b < 0) return Math.floor((stat * 2) / (2 - b));
  return stat;
}

function chainModifier(value, numerator, denominator) {
  return Math.floor((value * numerator) / denominator);
}

export function calcEffectiveSpeed({
  calc,
  genNum = 9,
  speciesName,
  level = 100,
  iv = 31,
  ev = 252,
  natureMod = 1, // 0.9 | 1 | 1.1
  boost = 0,
  scarf = false,
  tailwind = false,
  abilityDouble = false,
  protoBoost = false,
  paralyzed = false,
  ironBall = false
}) {
  const sp = resolveCalcSpecies(calc, genNum, speciesName);
  if (!sp) return null;

  const gen = calc.Generations.get(genNum);
  const clampedEv = Math.max(0, Math.min(252, Math.trunc(Number(ev) || 0)));
  const clampedIv = Math.max(0, Math.min(31, Math.trunc(Number(iv) ?? 31)));
  const clampedLv = Math.max(1, Math.min(100, Math.trunc(Number(level) || 100)));
  const nature = natureMod > 1 ? 'Timid' : natureMod < 1 ? 'Brave' : 'Serious';

  const mon = new calc.Pokemon(gen, sp.name, {
    level: clampedLv,
    nature,
    ivs: { spe: clampedIv },
    evs: { spe: clampedEv }
  });

  const rawSpe = mon.rawStats.spe;
  let spe = applyStage(rawSpe, boost);
  const modifiers = [];

  if (boost) modifiers.push(`${boost > 0 ? `+${boost}` : boost} 级`);
  if (scarf) {
    spe = chainModifier(spe, 3, 2);
    modifiers.push('讲究围巾 ×1.5');
  }
  if (protoBoost) {
    spe = chainModifier(spe, 3, 2);
    modifiers.push('古代/夸克 ×1.5');
  }
  if (abilityDouble) {
    spe = spe * 2;
    modifiers.push('特性翻倍 ×2');
  }
  if (tailwind) {
    spe = spe * 2;
    modifiers.push('顺风 ×2');
  }
  if (ironBall) {
    spe = Math.floor(spe / 2);
    modifiers.push('黑色铁球 ×0.5');
  }
  if (paralyzed) {
    spe = genNum >= 7 ? Math.floor(spe / 2) : Math.floor(spe / 4);
    modifiers.push(genNum >= 7 ? '麻痹 ×0.5' : '麻痹 ×0.25');
  }

  return {
    species: sp.name,
    baseSpe: sp.baseStats.spe,
    baseStats: { ...sp.baseStats },
    types: [...sp.types],
    rawSpe,
    effectiveSpe: spe,
    modifiers
  };
}

export function buildSpeedTiers({
  calc,
  genNum = 9,
  userSpeed,
  snapshotEntries = [],
  pokemonLookup = new Map(),
  level = 100,
  limit = 40,
  modes = ['scarf', 'maxPlus', 'max', 'zero']
}) {
  const gen = calc.Generations.get(genNum);
  const activeModes = new Set(modes);
  const rows = [];

  for (const entry of snapshotEntries.slice(0, limit)) {
    const sp = resolveCalcSpecies(calc, genNum, entry);
    if (!sp) continue;
    const info = pokemonLookup.get(entry.id) || entry;

    const addRow = (modeId, label, ev, iv, nature, scarf = false) => {
      const mon = new calc.Pokemon(gen, sp.name, {
        level,
        nature,
        ivs: { spe: iv },
        evs: { spe: ev }
      });
      const speed = scarf ? Math.floor((mon.rawStats.spe * 3) / 2) : mon.rawStats.spe;
      const delta = userSpeed - speed;
      rows.push({
        id: info.id,
        en: info.en || sp.name,
        zh: info.zh,
        usage: entry.usage,
        rank: entry.rank,
        baseSpe: sp.baseStats.spe,
        modeId,
        modeLabel: label,
        speed,
        delta,
        relation: delta > 0 ? 'slower' : delta < 0 ? 'faster' : 'tie'
      });
    };

    if (activeModes.has('scarf')) addRow('scarf', '围巾 252+', 252, 31, 'Timid', true);
    if (activeModes.has('maxPlus')) addRow('maxPlus', '极速 252+', 252, 31, 'Timid', false);
    if (activeModes.has('max')) addRow('max', '满速 252', 252, 31, 'Serious', false);
    if (activeModes.has('zero')) addRow('zero', '无努 0', 0, 31, 'Serious', false);
    if (activeModes.has('min')) addRow('min', '0速 0IV', 0, 0, 'Brave', false);
  }

  rows.sort((a, b) => (b.speed - a.speed) || ((b.usage || 0) - (a.usage || 0)) || a.id.localeCompare(b.id));
  return rows;
}

export function buildPresetFromDetail(calc, genNum, entry, detail) {
  const gen = calc.Generations.get(genNum);
  const sp = resolveCalcSpecies(calc, genNum, entry);
  const ignoredItems = new Set(['', 'none', 'nothing']);
  const ignoredAbilities = new Set(['', 'none', 'noability']);
  const ignoredTera = new Set(['', 'none', 'nothing']);
  const ignoredMoves = new Set(['', 'none', 'nothing']);

  const itemRow = (detail?.items || []).find(row => !ignoredItems.has(toId(row.name)) && gen.items.get(calc.toID(row.name)));
  const abilityRow = (detail?.abilities || []).find(row => !ignoredAbilities.has(toId(row.name)) && gen.abilities.get(calc.toID(row.name)));
  const teraRow = (detail?.teraTypes || []).find(row => !ignoredTera.has(toId(row.name)) && TYPES_ZH[row.name]);

  let nature = 'Serious';
  const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  const spreadRow = (detail?.spreads || [])[0];
  if (spreadRow?.name) {
    const raw = String(spreadRow.name);
    const colon = raw.indexOf(':');
    const nName = colon >= 0 ? raw.slice(0, colon).trim() : '';
    const evStr = colon >= 0 ? raw.slice(colon + 1).trim() : raw;
    if (nName && gen.natures.get(calc.toID(nName))) nature = nName;
    const nums = evStr.split('/').map(Number);
    if (nums.length === 6 && !nums.some(Number.isNaN)) {
      [evs.hp, evs.atk, evs.def, evs.spa, evs.spd, evs.spe] = nums;
    }
  }

  const moves = (detail?.moves || [])
    .filter(row => !ignoredMoves.has(toId(row.name)) && gen.moves.get(calc.toID(row.name)))
    .slice(0, 4)
    .map(row => gen.moves.get(calc.toID(row.name)).name);

  while (moves.length < 4) moves.push('');

  const defaultAbility = sp?.abilities?.[0] || '';
  return {
    species: sp?.name || entry?.en || '',
    id: entry?.id || toId(sp?.name || ''),
    level: 100,
    nature,
    ability: abilityRow ? gen.abilities.get(calc.toID(abilityRow.name)).name : defaultAbility,
    item: itemRow ? gen.items.get(calc.toID(itemRow.name)).name : '',
    teraType: teraRow ? teraRow.name : (sp?.types?.[0] || 'Normal'),
    isTera: false,
    status: '',
    evs,
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves
  };
}

export function formatKoChanceZh(ko, maxDamage) {
  if (!maxDamage) return '无伤害 / 免疫';
  if (!ko || !ko.n) return '未能击倒';
  const hits = ko.n;
  const label = hits === 1 ? '一击击倒 (OHKO)' : `${hits} 击击倒 (${hits}HKO)`;
  if (ko.chance >= 0.9999) return `确定 ${label}`;
  return `${(ko.chance * 100).toFixed(1)}% 概率 ${label}`;
}

export function runDamageCalc({
  calc,
  genNum = 9,
  attacker,
  defender,
  moveName,
  isCrit = false,
  field = {}
}) {
  const gen = calc.Generations.get(genNum);
  const atkSp = resolveCalcSpecies(calc, genNum, attacker.species || attacker.id);
  const defSp = resolveCalcSpecies(calc, genNum, defender.species || defender.id);
  if (!atkSp || !defSp) {
    return { error: !atkSp ? '当前世代计算库暂未收录攻击方形态。' : '当前世代计算库暂未收录防守方形态。' };
  }

  const moveData = moveName ? gen.moves.get(calc.toID(moveName)) : null;
  if (!moveData) {
    return { error: '请选择有效招式。' };
  }

  const buildMon = side => new calc.Pokemon(gen, resolveCalcSpecies(calc, genNum, side.species || side.id).name, {
    level: Math.max(1, Math.min(100, Number(side.level) || 100)),
    nature: side.nature || 'Serious',
    ability: side.ability || undefined,
    item: side.item || undefined,
    teraType: side.isTera && side.teraType ? side.teraType : undefined,
    status: side.status || undefined,
    evs: { ...side.evs },
    ivs: { ...side.ivs },
    boosts: { ...side.boosts }
  });

  const atkMon = buildMon(attacker);
  const defMon = buildMon(defender);
  const moveObj = new calc.Move(gen, moveData.name, { isCrit: Boolean(isCrit) });

  const fieldObj = new calc.Field({
    gameType: field.gameType === 'Doubles' ? 'Doubles' : 'Singles',
    weather: field.weather || undefined,
    terrain: field.terrain || undefined,
    attackerSide: {
      isHelpingHand: Boolean(field.helpingHand)
    },
    defenderSide: {
      isReflect: Boolean(field.reflect),
      isLightScreen: Boolean(field.lightScreen),
      isAuroraVeil: Boolean(field.auroraVeil),
      isSR: Boolean(field.stealthRock),
      spikes: Number(field.spikes) || 0
    }
  });

  const result = calc.calculate(gen, atkMon, defMon, moveObj, fieldObj);
  const [min, max] = result.range();
  const maxHp = defMon.maxHP();
  const minPct = maxHp ? (min / maxHp) * 100 : 0;
  const maxPct = maxHp ? (max / maxHp) * 100 : 0;
  const rawDamage = result.damage;
  const rolls = Array.isArray(rawDamage)
    ? (Array.isArray(rawDamage[0]) ? rawDamage[0] : rawDamage)
    : [Number(rawDamage) || 0];

  let ko = null;
  try {
    ko = result.kochance();
  } catch {
    ko = null;
  }

  let fullDesc = '';
  try {
    fullDesc = result.fullDesc();
  } catch {
    fullDesc = `${min}-${max} (${minPct.toFixed(1)} - ${maxPct.toFixed(1)}%)`;
  }

  return {
    error: null,
    moveName: moveData.name,
    moveType: moveData.type,
    moveCategory: moveData.category,
    moveBp: moveData.bp,
    min,
    max,
    maxHp,
    minPct,
    maxPct,
    remainMinPct: Math.max(0, 100 - maxPct),
    remainMaxPct: Math.max(0, 100 - minPct),
    rolls,
    ko,
    koZh: formatKoChanceZh(ko, max),
    fullDesc,
    attackerStats: { ...atkMon.stats },
    defenderStats: { ...defMon.stats },
    attackerTypes: [...atkSp.types],
    defenderTypes: [...defSp.types]
  };
}
