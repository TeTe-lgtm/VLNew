import { Sound } from '../audio/sound';
import { BAG_CAPACITY, FORGE_CUSTOM_COST, MAX_REFINE_LV } from '../shared/constants';
import { clamp, dist } from '../shared/isoMath';
import {
  EQUIP_SLOTS,
  generateCustomSetItem,
  generateEquipment,
  generateHoangKimWeapon,
  generateSetItem,
  getAffixTierRange,
  getCustomAffixPool,
  getItemPowerScore,
  getItemStatMap,
  getManualExpNext,
  getRefineStepConfig,
  LING_SHI_DEFS,
  PAPERDOLL_LABELS,
  RARITY_META,
  SECRET_MANUAL_PRECEPTS,
  SET_DEFS,
  SET_EQUIP_SLOTS,
  STAT_LABELS_VI,
  VALID_EQUIP_SLOTS,
} from '../shared/items';
import { WORLD_MAPS } from '../shared/maps';
import { getBountyListForMap, STORY_CHAPTERS } from '../shared/quests';
import { getSkillEffectDesc, SKILL_TREE_NODES, SKILLS } from '../shared/skills';
import { getEquippedSetCountsForHero } from '../shared/stats';
import { getSkillDuration, getSkillEffectiveMult, getSkillLevel, grantExp, shouldAutoSellItem } from '../engine/combat';
import {
  addFloatingText,
  clickIndicators,
  getCurrentMapDef,
  getDerivedStats,
  getHeroTitle,
  heroPoses,
  hooks,
  ICON_ART_URLS,
  invalidateStats,
  monsters,
  pushLog,
  shockwaves,
  spawnBurstParticles,
  state,
  tooltipEl,
  viewport,
  worldState,
} from '../engine/runtime';
import { openCityNpcModal } from './cityNpcs';

export function ensureHeroStory() {
  if (!state.hero.story || typeof state.hero.story.chapter !== 'number') {
    state.hero.story = { chapter: 0, killsA: 0, killsB: 0, scrolls: 0, refined3: false, completed: false, fragments: 0 };
  }
  return state.hero.story;
}

export function hasAnyRefined3() {
  const eq = state.hero.equipped || {};
  return Object.keys(eq).some(k => eq[k] && (eq[k].refine || 0) >= 3);
}

export function getStoryChapterStatus(chIdx) {
  const st = ensureHeroStory();
  const ch = STORY_CHAPTERS[chIdx];
  if (!ch) return { done: true, pct: 100, text: 'Đã hoàn thành toàn bộ Cốt Truyện Sơn Hà Xã Tắc!' };
  const aCur = Math.min(st.killsA || 0, ch.goalA);
  let done = aCur >= ch.goalA;
  const parts = [`${ch.nameA} ${aCur}/${ch.goalA}`];
  let totalWeight = ch.goalA;
  let curWeight = aCur;

  if (ch.kindB) {
    const bCur = Math.min(st.killsB || 0, ch.goalB);
    parts.push(`${ch.nameB} ${bCur}/${ch.goalB}`);
    totalWeight += ch.goalB;
    curWeight += bCur;
    if (bCur < ch.goalB) done = false;
  }
  if (ch.needRefine3) {
    const ok = !!(st.refined3 || hasAnyRefined3());
    if (ok) st.refined3 = true;
    parts.push(`Cường hóa +3 (${ok ? 'Xong' : 'Chưa'})`);
    totalWeight += 2;
    curWeight += ok ? 2 : 0;
    if (!ok) done = false;
  }
  if (ch.needScrolls) {
    const sc = Math.min(st.scrolls || 0, ch.needScrolls);
    parts.push(`Mật Thư ${sc}/${ch.needScrolls}`);
    totalWeight += ch.needScrolls;
    curWeight += sc;
    if (sc < ch.needScrolls) done = false;
  }
  return {
    done,
    pct: clamp((curWeight / Math.max(1, totalWeight)) * 100, 0, 100),
    text: parts.join(' · ')
  };
}

export function renderStoryTracker() {
  const panel = document.getElementById('story-panel');
  const badge = document.getElementById('story-ch-badge');
  const objEl = document.getElementById('story-obj-text');
  const fillEl = document.getElementById('story-bar-fill');
  const hintEl = document.getElementById('story-hint-text');
  if (!panel || !badge || !objEl || !fillEl || !hintEl) return;

  const st = ensureHeroStory();
  if (st.completed || st.chapter >= STORY_CHAPTERS.length) {
    panel.classList.remove('ready-claim');
    badge.textContent = 'Hoàn Thành';
    objEl.textContent = 'Võ Lâm Minh Chủ · Thử thách Kim Lôi Sơn Trang';
    fillEl.style.width = '100%';
    hintEl.textContent = '▸ Click mở Cốt Truyện (J) / Bản Đồ (M)';
    return;
  }

  const ch = STORY_CHAPTERS[st.chapter];
  const info = getStoryChapterStatus(st.chapter);
  badge.textContent = `Hồi ${st.chapter + 1}/${STORY_CHAPTERS.length}`;
  objEl.textContent = info.text;
  fillEl.style.width = `${info.pct}%`;
  panel.classList.toggle('ready-claim', info.done);
  hintEl.textContent = info.done
    ? '★ Đã hoàn thành! Click để nhận thưởng ngay'
    : `▸ Click mở Cốt Truyện (J) · Map: ${WORLD_MAPS[ch.mapId].shortName}`;
}

export function recordStoryProgress(mob) {
  const st = ensureHeroStory();
  if (st.completed || st.chapter >= STORY_CHAPTERS.length) return;
  const ch = STORY_CHAPTERS[st.chapter];
  let changed = false;
  if (mob.kind === ch.kindA && (st.killsA || 0) < ch.goalA) {
    st.killsA = (st.killsA || 0) + 1;
    changed = true;
  }
  if (ch.kindB && mob.kind === ch.kindB && (st.killsB || 0) < ch.goalB) {
    st.killsB = (st.killsB || 0) + 1;
    changed = true;
  }
  if (ch.needScrolls && mob.kind === ch.kindA && (st.scrolls || 0) < ch.needScrolls && Math.random() < 0.65) {
    st.scrolls = (st.scrolls || 0) + 1;
    addFloatingText(mob.wx, mob.wy, '+1 Mật Thư Hắc Phong', '#fde047', 1.02);
    pushLog(`Thu được [Mật Thư Hắc Phong] (${st.scrolls}/${ch.needScrolls})!`, 'gold');
    changed = true;
  }
  if (changed) {
    const info = getStoryChapterStatus(st.chapter);
    if (info.done) {
      Sound.dropGold();
      pushLog(`★ Hoàn thành mục tiêu [${ch.title}]! Mở Cốt Truyện (J) hoặc bấm khung bên phải để nhận thưởng!`, 'hoangkim');
    }
    renderStoryTracker();
    renderStoryModal();
    hooks.saveGame();
  }
}

export function claimStoryChapter() {
  const st = ensureHeroStory();
  if (st.completed || st.chapter >= STORY_CHAPTERS.length) return false;
  const ch = STORY_CHAPTERS[st.chapter];
  const info = getStoryChapterStatus(st.chapter);
  if (!info.done) {
    pushLog(`Chưa hoàn thành yêu cầu của [${ch.title}]!`, 'warn');
    return false;
  }
  const h = state.hero;
  h.silver += ch.silver || 0;
  h.tianShi = (h.tianShi || 0) + (ch.tianShi || 0);
  if (ch.gem) {
    if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
    h.lingShi[ch.gem] = (h.lingShi[ch.gem] || 0) + 1;
  }
  if (ch.fragment) {
    st.fragments = Math.max(st.fragments || 0, ch.fragment);
  }
  if (ch.equipRarity) {
    const eq = generateEquipment(ch.equipTier || 3, ch.equipRarity);
    if (h.bag.length < BAG_CAPACITY) h.bag.push(eq);
    else h.silver += eq.price;
  }
  if (ch.setReward) {
    const setIt = generateSetItem(ch.setReward, 6);
    if (h.bag.length < BAG_CAPACITY) h.bag.push(setIt);
    else h.silver += setIt.price;
  }

  Sound.levelUp();
  shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.25, maxRadius: 3.4, color: '#fde047', life: 0.72, maxLife: 0.72 });
  spawnBurstParticles(h.wx, h.wy, 26, '#fde047', 26, 110);
  addFloatingText(h.wx, h.wy, `HOÀN THÀNH ${ch.title.split(':')[0].toUpperCase()}!`, '#fde047', 1.32, ch.rewardText);
  pushLog(`★ Hoàn thành [${ch.title}] — Nhận ${ch.rewardText}!`, 'hoangkim');

  grantExp(ch.exp || 0, h.wx, h.wy);

  st.chapter++;
  st.killsA = 0;
  st.killsB = 0;
  st.scrolls = 0;
  if (st.chapter >= STORY_CHAPTERS.length) {
    st.completed = true;
    pushLog('★★★ Chúc mừng đạt danh hiệu [Võ Lâm Minh Chủ]! Bạn có thể chinh phục Bí Cảnh Kim Lôi Sơn Trang! ★★★', 'mythic');
  }
  renderStoryTracker();
  renderStoryModal();
  renderInventory();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
  return true;
}

export function navigateToStoryObjective() {
  const st = ensureHeroStory();
  if (st.completed || st.chapter >= STORY_CHAPTERS.length) {
    openWorldMapModal();
    return;
  }
  const ch = STORY_CHAPTERS[st.chapter];
  const info = getStoryChapterStatus(st.chapter);
  if (info.done) {
    claimStoryChapter();
    return;
  }
  if (ch.needRefine3 && (st.killsA || 0) >= ch.goalA && !hasAnyRefined3()) {
    openNpcWindow('blacksmith');
    pushLog('Hãy cường hóa 1 món trang bị lên +3 tại Thợ Rèn để hoàn thành Hồi 2!', 'gold');
    return;
  }
  if (worldState.activeMapId !== ch.mapId) {
    hooks.switchMap(ch.mapId);
  }
  const targetKind = ((st.killsA || 0) < ch.goalA || (ch.needScrolls && (st.scrolls || 0) < ch.needScrolls))
    ? ch.kindA
    : (ch.kindB || ch.kindA);
  let bestMob = null;
  let bestD = Infinity;
  for (const m of monsters) {
    if (!m.alive || m.kind !== targetKind) continue;
    const d = dist(state.hero.wx, state.hero.wy, m.wx, m.wy);
    if (d < bestD) { bestD = d; bestMob = m; }
  }
  document.getElementById('win-story').classList.remove('open');
  state.targetNpcId = null;
  state.targetLootId = null;
  if (bestMob) {
    state.targetMonsterId = bestMob.id;
    state.moveTarget = null;
    pushLog(`Tự động dẫn đường tới mục tiêu cốt truyện [${bestMob.name}]!`, 'gold');
  } else {
    state.targetMonsterId = null;
    state.moveTarget = { wx: ch.wx, wy: ch.wy };
    clickIndicators.push({ wx: ch.wx, wy: ch.wy, life: 0.55, maxLife: 0.55 });
  }
}


export function ensureHeroBounty() {
  const list = getBountyListForMap(worldState.activeMapId);
  if (!state.hero.bounty || typeof state.hero.bounty.idx !== 'number') {
    state.hero.bounty = { idx: 0, kills: 0, round: 1 };
  }
  state.hero.bounty.idx = ((state.hero.bounty.idx % list.length) + list.length) % list.length;
  if (!state.hero.bounty.round || state.hero.bounty.round < 1) state.hero.bounty.round = 1;
  return state.hero.bounty;
}

export function renderBountyPanel() {
  const b = ensureHeroBounty();
  const st = getBountyListForMap(worldState.activeMapId)[b.idx];
  const roundEl = document.getElementById('bounty-round');
  const nameEl = document.getElementById('bounty-target-name');
  const progEl = document.getElementById('bounty-progress-text');
  const barEl = document.getElementById('bounty-bar-fill');
  const rewEl = document.getElementById('bounty-reward-text');
  if (!roundEl || !nameEl || !progEl || !barEl || !rewEl || !st) return;

  const scale = 1 + (b.round - 1) * 0.2;
  const expVal = Math.round(st.exp * scale);
  const silVal = Math.round(st.silver * scale);
  const rarLabel = st.minRarity === 'gold' ? 'Tuyệt Phẩm' : (st.minRarity === 'purple' ? 'Linh Phẩm+' : 'Tinh Phẩm+');

  roundEl.textContent = `Vòng ${b.round}`;
  nameEl.textContent = `Diệt ${st.name}`;
  progEl.textContent = `${Math.min(b.kills, st.goal)}/${st.goal}`;
  barEl.style.width = `${clamp((b.kills / st.goal) * 100, 0, 100)}%`;
  rewEl.textContent = `Thưởng: +${expVal} EXP · +${silVal}B · +${st.tianShi || 1} Thiên Thạch · ${rarLabel}`;
}

export function recordBountyKill(mob) {
  const list = getBountyListForMap(worldState.activeMapId);
  const b = ensureHeroBounty();
  const st = list[b.idx];
  if (!st || mob.kind !== st.kind) return;
  b.kills = (b.kills || 0) + 1;
  if (b.kills >= st.goal) {
    const h = state.hero;
    const scale = 1 + (b.round - 1) * 0.2;
    const expReward = Math.round(st.exp * scale);
    const silverReward = Math.round(st.silver * scale);
    const stoneReward = st.tianShi || 1;

    h.silver += silverReward;
    h.tianShi = (h.tianShi || 0) + stoneReward;
    if (st.potKind === 'hp') h.hpPotions += st.potQty;
    else if (st.potKind === 'mp') h.mpPotions += st.potQty;
    else if (st.potKind === 'rejuv') h.rejuvPotions = (h.rejuvPotions || 0) + st.potQty;
    else if (st.potKind === 'pill') h.pillPotions = (h.pillPotions || 0) + st.potQty;

    const rewardEq = st.minRarity === 'gold'
      ? generateHoangKimWeapon(st.tier)
      : generateEquipment(st.tier, st.minRarity);
    let eqMsg = '';
    if (h.bag.length < BAG_CAPACITY) {
      h.bag.push(rewardEq);
      eqMsg = ` + [${rewardEq.name}]`;
      renderInventory();
    } else {
      h.silver += rewardEq.price;
      eqMsg = ` (+${rewardEq.price}B quy đổi)`;
    }

    Sound.dropGold();
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 2.6, color: '#facc15', life: 0.62, maxLife: 0.62 });
    spawnBurstParticles(h.wx, h.wy, 24, '#fde047', 18, 95);
    addFloatingText(h.wx, h.wy, `HOÀN THÀNH TREO THƯỞNG!`, '#fde047', 1.22, `+${silverReward} Bạc · +${stoneReward} Thiên Thạch`);
    pushLog(`Hoàn thành Treo Thưởng [${st.name}]! Nhận +${expReward} EXP, +${silverReward} Bạc, +${stoneReward} Thiên Thạch${eqMsg}.`, 'hoangkim');

    grantExp(expReward, h.wx, h.wy);

    b.kills = 0;
    b.idx = (b.idx + 1) % list.length;
    if (b.idx === 0) b.round++;
  }
  renderBountyPanel();
  hooks.saveGame();
}

export function navigateToBounty() {
  const h = state.hero;
  if (h.dead) return;
  const b = ensureHeroBounty();
  const st = getBountyListForMap(worldState.activeMapId)[b.idx];
  if (!st) return;

  let targetMob = null;
  let bestD = Infinity;
  for (const m of monsters) {
    if (!m.alive || m.kind !== st.kind) continue;
    const d = dist(h.wx, h.wy, m.wx, m.wy);
    if (d < bestD) {
      bestD = d;
      targetMob = m;
    }
  }
  state.targetNpcId = null;
  state.targetLootId = null;
  if (targetMob) {
    state.targetMonsterId = targetMob.id;
    state.moveTarget = null;
    pushLog(`Tự động dẫn đường săn [${st.name}] (${b.kills}/${st.goal}).`, 'gold');
  } else {
    state.targetMonsterId = null;
    state.moveTarget = { wx: st.wx, wy: st.wy };
    clickIndicators.push({ wx: st.wx, wy: st.wy, life: 0.55, maxLife: 0.55 });
    pushLog(`Đang di chuyển tới bãi [${st.name}]...`, 'gold');
  }
}

export function getGoldOrbitRingSvg() {
  // Classic VLTK 1 smooth golden orbit ring with 2 glowing white-gold pearls (matching reference)
  return `<svg class="gold-orbit-ring" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="24" r="20.5" fill="none" stroke="#facc15" stroke-width="1.6"/>
    <circle cx="24" cy="3.5" r="3" fill="#ffffff" stroke="#facc15" stroke-width="1"/>
    <circle cx="8" cy="37" r="2.7" fill="#fffbeb" stroke="#facc15" stroke-width="1"/>
  </svg>`;
}

// Hand-painted Wuxia Icon Sprite Sheet Slicer (14 inner-cropped icons across 3 sheets -> DOM + Canvas)

export function applyPotionArtIcons() {
  const map = [
    ['pot_hp', 'img-pot-hp'],
    ['pot_mp', 'img-pot-mp'],
    ['pot_rejuv', 'img-pot-rejuv'],
    ['pot_pill', 'img-pot-pill']
  ];
  for (const [key, elId] of map) {
    const url = ICON_ART_URLS[key];
    const el = document.getElementById(elId) as HTMLImageElement | null;
    if (url && el) {
      el.src = url;
      el.classList.add('loaded');
    }
  }
}

export function getItemIconSvg(slot, rarity, large = false) {
  if (ICON_ART_URLS[slot]) {
    return `<img class="item-art-img" src="${ICON_ART_URLS[slot]}" alt="" referrerpolicy="no-referrer" />`;
  }
  const isGold = rarity === 'gold';
  const isBlue = rarity === 'blue';
  const stroke = isGold ? '#fff3bf' : (isBlue ? '#7dd3fc' : '#e2e8f0');
  const fill = isGold ? '#d97706' : (isBlue ? '#1d4ed8' : '#475569');
  const w = large ? 62 : 28;
  const h = large ? 62 : 28;

  if (slot === 'weapon') {
    if (large) {
      return `<svg width="64" height="106" viewBox="0 0 64 106" aria-hidden="true" style="position:relative;z-index:2;">
        <defs>
          <linearGradient id="bladeG_${rarity}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${isGold ? '#fff9db' : '#e0f2fe'}"/>
            <stop offset="55%" stop-color="${isGold ? '#fbbf24' : '#38bdf8'}"/>
            <stop offset="100%" stop-color="${isGold ? '#b45309' : '#1e3a8a'}"/>
          </linearGradient>
        </defs>
        <rect x="33" y="10" width="4" height="17" rx="1" fill="#dc2626" stroke="#facc15" stroke-width="0.9"/>
        <circle cx="35" cy="9" r="3" fill="#facc15"/>
        <path d="M23 28c4-3 20-3 24 0-3 4-7 5-12 5s-9-1-12-5z" fill="#eab308" stroke="#fef08a" stroke-width="1.2"/>
        <path d="M35 32l4 2-7 54-7 7 3-11 7-52z" fill="url(#bladeG_${rarity})" stroke="${isGold ? '#fffbeb' : '#bae6fd'}" stroke-width="1.1"/>
        <line x1="34" y1="36" x2="29" y2="84" stroke="${isGold ? '#ef4444' : '#38bdf8'}" stroke-width="1.5" stroke-dasharray="4 4"/>
        <path d="M25 88l0-10m-5 5l10 0m-8-3l6 6m0-6l-6 6" stroke="#ffffff" stroke-width="1.4" opacity="0.92"/>
      </svg>`;
    }
    return `<svg width="${w}" height="${h}" viewBox="0 0 28 28" aria-hidden="true" style="position:relative;z-index:2;">
      <path d="M21 4l3 3-12 12-3-3L21 4z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
      <path d="M8 16l4 4m-5 1l-2 2" stroke="${isGold ? '#ffd43b' : '#f5cd6a'}" stroke-width="2.2" stroke-linecap="round"/>
      ${isGold ? '<circle cx="10.5" cy="17.5" r="1.7" fill="#ef4444"/>' : ''}
    </svg>`;
  }
  if (slot === 'helm') {
    return `<svg width="${large ? 56 : 28}" height="${large ? 48 : 28}" viewBox="0 0 48 44" aria-hidden="true" style="position:relative;z-index:2;">
      <path d="M18 5h14l-2 18H16L18 5z" fill="${isGold ? '#f59e0b' : '#bae6fd'}" stroke="${isGold ? '#fef08a' : '#0284c7'}" stroke-width="1.6"/>
      <path d="M21 7v14M25 7v14M29 7v14" stroke="${isGold ? '#78350f' : '#0369a1'}" stroke-width="1.3"/>
      <path d="M12 24c4-4 20-4 26 2l-5 7-15 6-6-15z" fill="${isGold ? '#fbbf24' : '#38bdf8'}" stroke="#e0f2fe" stroke-width="1.5"/>
      <circle cx="21" cy="27" r="2.6" fill="#fff"/>
    </svg>`;
  }
  if (slot === 'armor') {
    if (large) {
      return `<svg width="64" height="80" viewBox="0 0 64 80" aria-hidden="true" style="position:relative;z-index:2;">
        <path d="M22 8l10 8 10-8 14 14-8 12-4-4v42H20V30l-4 4-8-12L22 8z" fill="${isGold ? '#b91c1c' : '#e0f2fe'}" stroke="${isGold ? '#facc15' : '#0284c7'}" stroke-width="2"/>
        <path d="M24 10l8 16 8-16M32 26v44" stroke="${isGold ? '#fde047' : '#0284c7'}" stroke-width="2.5"/>
        <path d="M12 18l10 6M52 18l-10 6M22 44h20" stroke="${isGold ? '#facc15' : '#38bdf8'}" stroke-width="2.4"/>
        <polygon points="32,32 37,42 32,52 27,42" fill="${isGold ? '#facc15' : '#0ea5e9'}"/>
      </svg>`;
    }
    return `<svg width="${w}" height="${h}" viewBox="0 0 28 28" aria-hidden="true" style="position:relative;z-index:2;">
      <path d="M9 5l5 3 5-3 4 4-3 4v10H8V13L5 9l4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
      <path d="M14 8v15" stroke="#f5cd6a" stroke-width="1.2"/>
    </svg>`;
  }
  if (slot === 'pants') {
    if (large) {
      return `<svg width="56" height="58" viewBox="0 0 56 58" aria-hidden="true" style="position:relative;z-index:2;">
        <path d="M12 6h32l4 46H34l-6-24-6 24H8L12 6z" fill="${isGold ? '#991b1b' : (isBlue ? '#1e3a8a' : '#334155')}" stroke="${isGold ? '#facc15' : '#93c5fd'}" stroke-width="2"/>
        <path d="M12 13h32" stroke="${isGold ? '#fde047' : '#38bdf8'}" stroke-width="2.6"/>
        <rect x="24" y="9.5" width="8" height="7" rx="1.5" fill="${isGold ? '#f59e0b' : '#60a5fa'}" stroke="#fef08a" stroke-width="1"/>
        <path d="M14 34h10M32 34h10" stroke="${isGold ? '#fbbf24' : '#7dd3fc'}" stroke-width="1.8"/>
      </svg>`;
    }
    return `<svg width="${w}" height="${h}" viewBox="0 0 28 28" aria-hidden="true" style="position:relative;z-index:2;">
      <path d="M7 4h14l2 20h-6l-3-11-3 11H5L7 4z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
      <path d="M7 8h14" stroke="#f5cd6a" stroke-width="1.5"/>
    </svg>`;
  }
  if (slot === 'amulet') {
    return `<svg width="${large ? 64 : 28}" height="${large ? 30 : 28}" viewBox="0 0 64 30" aria-hidden="true" style="position:relative;z-index:2;">
      <path d="M12 14c8-10 34-10 42 0-8 10-34 10-42 0z" fill="none" stroke="#ef4444" stroke-width="2.5"/>
      <circle cx="14" cy="16" r="5" fill="#dc2626" stroke="#fca5a5" stroke-width="1.3"/>
      <circle cx="27" cy="9" r="3" fill="#f87171"/>
      <circle cx="38" cy="9" r="3" fill="#f87171"/>
      <circle cx="49" cy="14" r="3.2" fill="#f87171"/>
      <circle cx="36" cy="20" r="3" fill="#ef4444"/>
    </svg>`;
  }
  if (slot === 'pendant') {
    return `<svg width="${large ? 34 : 28}" height="${large ? 52 : 28}" viewBox="0 0 34 52" aria-hidden="true" style="position:relative;z-index:2;">
      <circle cx="17" cy="11" r="6" fill="#dc2626" stroke="#fca5a5" stroke-width="1.4"/>
      <path d="M11 18h12l-2 14h-8l-2-14z" fill="#ef4444" stroke="#60a5fa" stroke-width="1.4"/>
      <path d="M12 34l-3 12M17 34v13M22 34l3 12" stroke="#3b82f6" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }
  // horse
  return `<svg width="${large ? 64 : 28}" height="${large ? 84 : 28}" viewBox="0 0 64 84" aria-hidden="true" style="position:relative;z-index:2;">
    <path d="M16 78l4-36 6-14-4-10 6-6 6 5 10-3-3 8 8 4-9 6 6 14 4 32H16z" fill="#2c2420" stroke="#78716c" stroke-width="1.4"/>
    <path d="M27 12l8-6 12 2-6 7" fill="#1c1917"/>
    <circle cx="29" cy="20" r="1.8" fill="#fef08a"/>
    <path d="M18 52c8-4 22-4 30 0l-2 12c-8-3-18-3-26 0l-2-12z" fill="#0f766e" stroke="#f59e0b" stroke-width="1.5"/>
    <path d="M24 56h18" stroke="#ef4444" stroke-width="2.5"/>
  </svg>`;
}


export function getComparableEquippedInfo(bagItem) {
  if (!bagItem || !VALID_EQUIP_SLOTS.includes(bagItem.slot)) return { item: null, badge: '[Đang Trang Bị]' };
  const eq = state.hero.equipped;
  return { item: eq[bagItem.slot] || null, badge: '[Đang Trang Bị]' };
}

export function formatDeltaBadge(diff, suffix = '') {
  if (diff > 0) return `<span class="tt-delta up">▲ +${diff}${suffix}</span>`;
  if (diff < 0) return `<span class="tt-delta down">▼ ${diff}${suffix}</span>`;
  return `<span class="tt-delta eq">(=)</span>`;
}

export function buildTooltipCardHtml(item: any, opts: any = {}) {
  const {
    isEquippedCard = false,
    roleBadge = '',
    isPinned = false,
    compareItem = null,
    hintText = ''
  } = opts;

  const suffix = item.baseStat.endsWith('Pct') ? '%' : '';
  const rm = RARITY_META[item.rarity] || RARITY_META.white;
  const rarityText = item.rarity === 'mythic'
    ? '✦ Truyền Thế ✦'
    : (item.rarity === 'gold' ? '★ Tuyệt Phẩm ★' : rm.name);
  const refTag = item.refine > 0 ? ` (+${item.refine})` : '';
  const lockTag = item.locked ? ' · [Bảo Vệ]' : '';

  const titlePrefix = item.rarity === 'mythic' ? '✦ ' : (item.rarity === 'gold' ? '★ ' : '');
  const titleSuffix = item.rarity === 'mythic' ? ' ✦' : (item.rarity === 'gold' ? ' ★' : '');

  // Precompute stat maps for comparison (when rendering a bag item alongside an equipped item)
  const hasCompare = !isEquippedCard && !!compareItem;
  const bagTotals = hasCompare ? getItemStatMap(item) : null;
  const eqTotals = hasCompare ? getItemStatMap(compareItem) : null;
  const eqAffixMap = {};
  if (hasCompare && Array.isArray(compareItem.affixes)) {
    for (const af of compareItem.affixes) {
      eqAffixMap[af.key] = (eqAffixMap[af.key] || 0) + af.value;
    }
  }

  // Power score delta chip at card top
  let powerChipHtml = '';
  if (hasCompare) {
    const pDiff = getItemPowerScore(item) - getItemPowerScore(compareItem);
    const pCls = pDiff > 0 ? 'up' : (pDiff < 0 ? 'down' : 'eq');
    const pTxt = pDiff > 0 ? `Lực +${pDiff} ▲` : (pDiff < 0 ? `Lực ${pDiff} ▼` : 'Lực =');
    powerChipHtml = `<span class="tt-power-chip ${pCls}">${pTxt}</span>`;
  } else {
    powerChipHtml = `<span class="tt-power-chip eq">Lực ${getItemPowerScore(item)}</span>`;
  }

  const badgeCls = isEquippedCard ? 'equipped' : (isPinned ? 'pinned' : 'bag');
  const badgeLabel = roleBadge || (isEquippedCard ? '[Đang Trang Bị]' : (isPinned ? '★ Đã Chọn' : 'Trong Hành Trang'));

  // Base stat row with delta
  let baseDeltaHtml = '';
  let baseIsNew = false;
  if (hasCompare) {
    if (compareItem.baseStat === item.baseStat) {
      baseDeltaHtml = formatDeltaBadge((item.baseValue || 0) - (compareItem.baseValue || 0), suffix);
    } else if (eqTotals[item.baseStat] !== undefined) {
      baseDeltaHtml = formatDeltaBadge((item.baseValue || 0) - eqTotals[item.baseStat], suffix);
    } else {
      baseIsNew = true;
      baseDeltaHtml = `<span class="tt-delta new">✦ Mới</span>`;
    }
  }

  // Magic affixes list with per-line delta & new-stat highlight
  let magicHtml = '';
  if (item.affixes && item.affixes.length > 0) {
    const baseLineCls = item.rarity === 'mythic'
      ? 'tt-magic-line mythic'
      : (item.rarity === 'gold' ? 'tt-magic-line gold' : (item.rarity === 'purple' ? 'tt-magic-line purple' : 'tt-magic-line'));

    magicHtml = `<div class="tt-magic-list">` +
      item.affixes.map(af => {
        let deltaHtml = '';
        let newCls = '';
        if (hasCompare) {
          const eqHasKey = eqTotals[af.key] !== undefined;
          if (!eqHasKey) {
            newCls = ' is-new-stat';
            deltaHtml = `<span class="tt-delta new">★ Mới</span>`;
          } else {
            const eqRefVal = eqAffixMap[af.key] !== undefined ? eqAffixMap[af.key] : eqTotals[af.key];
            deltaHtml = formatDeltaBadge(af.value - eqRefVal, af.suffix || '');
          }
        }
        const afLabel = (STAT_LABELS_VI[af.key] && STAT_LABELS_VI[af.key].label) || af.label;
        return `<div class="${baseLineCls}${newCls} tt-stat-row"><span>${afLabel} +${af.value}${af.suffix}</span>${deltaHtml}</div>`;
      }).join('') +
      `</div>`;
  }

  // Lost stats present ONLY on equipped item (shown cleanly on bag card so player knows trade-offs)
  let lostHtml = '';
  if (hasCompare) {
    const lostRows = [];
    for (const k of Object.keys(eqTotals)) {
      if (bagTotals[k] === undefined && eqTotals[k] > 0) {
        const meta = STAT_LABELS_VI[k] || { label: k, suffix: '' };
        lostRows.push(`<div class="tt-lost-row"><span>${meta.label}</span><span>▼ -${eqTotals[k]}${meta.suffix}</span></div>`);
      }
    }
    if (lostRows.length > 0) {
      lostHtml = `
        <div class="tt-lost-block">
          <div class="tt-lost-title">Mất khi thay trang bị:</div>
          ${lostRows.slice(0, 4).join('')}
        </div>
      `;
    }
  }

  // Named Set synergy block
  let setHtml = '';
  if (item.setId && SET_DEFS[item.setId]) {
    const sDef = SET_DEFS[item.setId];
    const sc = getEquippedSetCountsForHero(state.hero);
    const curCount = sc[item.setId] || 0;
    setHtml = `
      <div class="tt-set-block">
        <div class="tt-set-title">${sDef.name} (${curCount}/6)</div>
        ${sDef.bonuses.map(b =>
          `<div class="tt-set-line ${curCount >= b.req ? 'active' : ''}">${curCount >= b.req ? '✓ ' : '· '}${b.text}</div>`
        ).join('')}
      </div>
    `;
  }

  // +7 / +10 Refine Hidden Attribute Unlocks & Socketed Linh Thạch
  let refineBonusHtml = '';
  const refLv = item.refine || 0;
  if (refLv >= 7) {
    refineBonusHtml += `<div class="refine-bonus-tt">★ Kích hoạt Cường Hóa +7: +4% Công vật lý · +70 Máu</div>`;
  }
  if (refLv >= 10) {
    refineBonusHtml += `<div class="refine-bonus-tt" style="color:#fb923c;">✦ Kích hoạt Cường Hóa +10: +8% ST chí mạng · +4% Xuyên giáp</div>`;
  }
  let socketHtml = '';
  if (item.socketGem && LING_SHI_DEFS[item.socketGem]) {
    const g = LING_SHI_DEFS[item.socketGem];
    socketHtml = `<div class="socket-tag-tt">◆ Khảm Linh Thạch: <strong style="color:${g.color};">${g.name}</strong> (${g.desc})</div>`;
  }

  const cardCls = `tt-card ${isEquippedCard ? 'equipped-card' : 'bag-card'} rarity-${item.rarity || 'white'}`;
  const baseLabelText = STAT_LABELS_VI[item.baseStat] ? `${STAT_LABELS_VI[item.baseStat].label} cơ bản` : item.baseLabel;

  return `
    <div class="${cardCls}">
      <div class="tt-card-top">
        <span class="tt-role-badge ${badgeCls}">${badgeLabel}</span>
        ${powerChipHtml}
      </div>
      <div class="tt-name ${item.rarity}">${titlePrefix}${item.name}${refTag}${titleSuffix}</div>
      <div class="tt-type" style="${item.rarity === 'gold' ? 'color:#f5cd6a;' : (item.rarity === 'mythic' ? 'color:#fda4af;' : '')}">${item.slotLabel} · ${rarityText} · Bậc ${item.tier}${lockTag}</div>
      <div class="tt-base${baseIsNew ? ' is-new-stat' : ''} tt-stat-row">
        <span>${baseLabelText}: +${item.baseValue}${suffix}</span>
        ${baseDeltaHtml}
      </div>
      ${magicHtml}
      ${refineBonusHtml}
      ${socketHtml}
      ${lostHtml}
      ${setHtml}
      <div class="tt-price"><span>Giá bán: ${item.price} Bạc</span></div>
      ${hintText ? `<div class="tt-hint">${hintText}</div>` : ''}
    </div>
  `;
}

export let tooltipAnchorMode = 'mouse';
let tooltipAnchorEl = null;

export function showTooltip(item: any, evOrEl: any, isEquipped: boolean, options: any = {}) {
  if (!item) {
    hideTooltip(true);
    return;
  }
  const isPinned = !!options.pinned;
  const source = options.source || (isEquipped ? 'paperdoll' : 'inventory');
  tooltipAnchorMode = source;
  tooltipAnchorEl = options.anchorEl || (evOrEl && evOrEl.currentTarget instanceof Element ? evOrEl.currentTarget : null);

  if (isEquipped) {
    tooltipEl.innerHTML = buildTooltipCardHtml(item, {
      isEquippedCard: true,
      roleBadge: '[Đang Trang Bị]',
      hintText: 'Click trái: Chọn (Cường Hóa / Bảo Vệ / Gỡ) · Chuột phải: Gỡ nhanh'
    });
  } else {
    const cmp = getComparableEquippedInfo(item);
    const bagHint = state.sellMode
      ? 'Click trái: Bán ngay lấy Ngân lượng'
      : (isPinned
        ? 'Đang ghim so sánh · Bấm "Trang Bị" / Đúp chuột để mặc'
        : 'Click: Ghim so sánh · Đúp chuột: Mặc · Chuột phải: Bán');
    const bagCardHtml = buildTooltipCardHtml(item, {
      isEquippedCard: false,
      isPinned,
      compareItem: cmp.item,
      hintText: bagHint
    });
    const eqCardHtml = cmp.item
      ? buildTooltipCardHtml(cmp.item, {
          isEquippedCard: true,
          roleBadge: cmp.badge,
          hintText: 'Đang mặc trên người · Bảng so sánh đối chiếu'
        })
      : '';
    tooltipEl.innerHTML = bagCardHtml + eqCardHtml;
  }

  tooltipEl.classList.add('show');
  positionTooltip(evOrEl);
}

export function positionTooltip(evOrEl) {
  if (!tooltipEl.classList.contains('show')) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  const rect = tooltipEl.getBoundingClientRect();
  const dockEl = document.getElementById('hud-bottom');
  const dockTop = dockEl ? dockEl.getBoundingClientRect().top : vh;

  // Helper: vertically clamp without going off-screen (prefer staying above bottom dock if fits)
  const clampTop = (desiredTop) => {
    const maxAboveDock = dockTop - rect.height - 8;
    const maxViewport = vh - rect.height - margin;
    const upperLimit = maxAboveDock >= margin ? maxAboveDock : maxViewport;
    return clamp(desiredTop, margin, Math.max(margin, upperLimit));
  };

  let left = margin;
  let top = margin;

  if (tooltipAnchorMode === 'inventory') {
    const invWin = document.getElementById('win-inventory');
    const invRect = invWin && invWin.classList.contains('open') ? invWin.getBoundingClientRect() : null;
    const cellRect = tooltipAnchorEl && tooltipAnchorEl.isConnected ? tooltipAnchorEl.getBoundingClientRect() : null;

    if (invRect) {
      // Place cleanly to the LEFT of the Inventory window so it NEVER covers bag slots or bottom action buttons!
      const leftOfInv = invRect.left - rect.width - 10;
      if (leftOfInv >= margin) {
        left = leftOfInv;
      } else {
        // Narrow viewport fallback: clamp cleanly within screen while trying to stay left of hovered cell
        const refX = cellRect ? cellRect.left : invRect.left;
        left = clamp(refX - rect.width - 10, margin, Math.max(margin, vw - rect.width - margin));
      }
      const desiredY = cellRect ? (cellRect.top - 22) : invRect.top;
      top = clampTop(desiredY);
    } else if (evOrEl && typeof evOrEl.clientX === 'number') {
      left = evOrEl.clientX - rect.width - 14;
      if (left < margin) left = evOrEl.clientX + 14;
      left = clamp(left, margin, Math.max(margin, vw - rect.width - margin));
      top = clampTop(evOrEl.clientY - 16);
    }
  } else if (tooltipAnchorMode === 'paperdoll') {
    const charWin = document.getElementById('win-attributes');
    const pdEl = (charWin && charWin.classList.contains('open')) ? charWin : document.getElementById('jx-paperdoll');
    const pdRect = pdEl ? pdEl.getBoundingClientRect() : null;
    const slotRect = tooltipAnchorEl && tooltipAnchorEl.isConnected ? tooltipAnchorEl.getBoundingClientRect() : null;
    if (pdRect) {
      left = pdRect.right + 10;
      if (left + rect.width > vw - margin) {
        left = Math.max(margin, vw - rect.width - margin);
      }
      top = clampTop(slotRect ? (slotRect.top - 12) : pdRect.top);
    } else if (evOrEl && typeof evOrEl.clientX === 'number') {
      left = clamp(evOrEl.clientX + 14, margin, Math.max(margin, vw - rect.width - margin));
      top = clampTop(evOrEl.clientY + 12);
    }
  } else if (evOrEl && typeof evOrEl.clientX === 'number') {
    const pad = 14;
    left = evOrEl.clientX + pad;
    if (left + rect.width > vw - margin) {
      left = evOrEl.clientX - rect.width - pad;
    }
    left = clamp(left, margin, Math.max(margin, vw - rect.width - margin));
    top = clampTop(evOrEl.clientY + pad);
  }

  tooltipEl.style.left = Math.round(left) + 'px';
  tooltipEl.style.top = Math.round(top) + 'px';
}

export function showPinnedBagTooltip() {
  const invOpen = document.getElementById('win-inventory').classList.contains('open');
  if (!invOpen || state.selectedBagIndex === null) return false;
  const item = state.hero.bag[state.selectedBagIndex];
  if (!item) {
    state.selectedBagIndex = null;
    return false;
  }
  const cell = document.querySelector(`#inv-grid .item-cell[data-bag-idx="${state.selectedBagIndex}"]`);
  showTooltip(item, null, false, { pinned: true, source: 'inventory', anchorEl: cell || null });
  return true;
}

export function hideTooltip(force = false) {
  if (!force && state.selectedBagIndex !== null) {
    if (showPinnedBagTooltip()) return;
  }
  tooltipEl.classList.remove('show');
}

export function equipItem(bagIndex) {
  const h = state.hero;
  const item = h.bag[bagIndex];
  if (!item || !VALID_EQUIP_SLOTS.includes(item.slot)) return;

  const targetSlot = item.slot;
  if (h.equipped[targetSlot] && h.equipped[targetSlot].locked) {
    pushLog(`Trang bị [${h.equipped[targetSlot].name}] đang được Bảo Vệ — hãy mở khóa trước khi thay!`, 'warn');
    return;
  }

  const prev = h.equipped[targetSlot];
  h.equipped[targetSlot] = item;
  invalidateStats();
  if (prev) {
    h.bag[bagIndex] = prev;
  } else {
    h.bag.splice(bagIndex, 1);
  }
  state.selectedBagIndex = null;

  const stats = getDerivedStats();
  h.hp = Math.min(h.hp, stats.maxHp);
  h.mp = Math.min(h.mp, stats.maxMp);

  Sound.equip();
  hideTooltip(true);
  const rm = RARITY_META[item.rarity] || RARITY_META.white;
  pushLog(`Đã trang bị [${item.name}].`, rm.logCls);
  renderPaperdoll();
  renderInventory();
  renderAttributes();
  hooks.updateHUD();
  hooks.saveGame();
}

export function unequipItem(slotKey) {
  const h = state.hero;
  const item = h.equipped[slotKey];
  if (!item) return;
  if (item.locked) {
    pushLog(`[${item.name}] đang được Bảo Vệ — bấm nút "Bảo Vệ" để mở trước khi gỡ!`, 'warn');
    return;
  }
  if (h.bag.length >= BAG_CAPACITY) {
    pushLog('Hành trang đã đầy, không thể gỡ trang bị!', 'warn');
    return;
  }
  h.bag.push(item);
  h.equipped[slotKey] = null;
  invalidateStats();
  if (state.selectedPdSlot === slotKey) state.selectedPdSlot = null;

  const stats = getDerivedStats();
  h.hp = Math.min(h.hp, stats.maxHp);
  h.mp = Math.min(h.mp, stats.maxMp);

  Sound.equip();
  hideTooltip();
  renderPaperdoll();
  renderInventory();
  renderAttributes();
  hooks.updateHUD();
  hooks.saveGame();
}

export function sellBagItem(bagIndex) {
  const h = state.hero;
  const item = h.bag[bagIndex];
  if (!item) return;
  if (item.locked) {
    pushLog(`[${item.name}] đang được Bảo Vệ, không thể bán!`, 'warn');
    return;
  }
  h.bag.splice(bagIndex, 1);
  if (state.selectedBagIndex === bagIndex) {
    state.selectedBagIndex = null;
  } else if (state.selectedBagIndex !== null && state.selectedBagIndex > bagIndex) {
    state.selectedBagIndex--;
  }
  h.silver += item.price;
  Sound.coin();
  hideTooltip(true);
  pushLog(`Đã bán [${item.name}] thu về +${item.price} Bạc.`, 'gold');
  renderInventory();
  hooks.updateHUD();
  hooks.saveGame();
}

export function renderPaperdoll() {
  const h = state.hero;
  const stats = getDerivedStats();
  const powerEl = document.getElementById('pd-power-val');
  if (powerEl) powerEl.textContent = String(stats.combatPower);

  // Render live active Set Synergy strip
  const setStrip = document.getElementById('pd-set-strip');
  if (setStrip) {
    const sc = stats.setCounts || {};
    const entries = Object.keys(sc)
      .filter(id => SET_DEFS[id] && sc[id] > 0)
      .sort((a, b) => sc[b] - sc[a]);
    if (entries.length === 0) {
      setStrip.textContent = 'Chưa kích hoạt Ấn Ký Bộ (0/6)';
    } else {
      setStrip.innerHTML = entries.map(id => {
        const cnt = sc[id];
        const sDef = SET_DEFS[id];
        const cls = cnt >= 4 ? 'pd-set-chip tier-high' : (cnt >= 2 ? 'pd-set-chip' : '');
        return `<span class="${cls}">${sDef.shortName} ${cnt}/6</span>`;
      }).join(' · ');
    }
  }

  const captionEl = document.getElementById('pd-hero-caption');
  if (captionEl) captionEl.textContent = `${getHeroTitle()} · Cấp ${h.level}`;

  const quickEl = document.getElementById('pd-quick-stats');
  if (quickEl) {
    quickEl.innerHTML = `
      <div><span class="pd-qstat-k">Máu</span><span class="pd-qstat-v">${stats.maxHp}</span></div>
      <div><span class="pd-qstat-k">Công vật lý</span><span class="pd-qstat-v fire">${stats.atk}</span></div>
      <div><span class="pd-qstat-k">Công lửa</span><span class="pd-qstat-v gold">${stats.fireDmg}</span></div>
      <div><span class="pd-qstat-k">Giáp</span><span class="pd-qstat-v">${stats.def}</span></div>
    `;
  }

  const slotNodes = document.querySelectorAll('#jx-paperdoll [data-pd-slot]');
  slotNodes.forEach(node => {
    const slotKey = node.getAttribute('data-pd-slot');
    const item = h.equipped[slotKey];
    node.classList.toggle('occupied', !!item);
    node.classList.toggle('rarity-blue', !!(item && item.rarity === 'blue'));
    node.classList.toggle('rarity-purple', !!(item && item.rarity === 'purple'));
    node.classList.toggle('rarity-gold', !!(item && item.rarity === 'gold'));
    node.classList.toggle('rarity-mythic', !!(item && item.rarity === 'mythic'));
    node.classList.toggle('selected', state.selectedPdSlot === slotKey);

    if (item) {
      const showRing = item.rarity === 'gold' || item.rarity === 'mythic';
      const lockHtml = item.locked ? '<span class="pd-lock-badge" title="Đang bảo vệ">BV</span>' : '';
      const refHtml = item.refine > 0 ? `<span class="pd-refine-badge">+${item.refine}</span>` : '';
      const setDot = item.setId ? '<span class="pd-set-dot" title="Thuộc Bộ Truyền Thế">✦</span>' : '';
      const cornerTag = slotKey !== 'horse'
        ? `<span class="pd-corner-tag">${PAPERDOLL_LABELS[slotKey]}</span>`
        : '';
      const horseInfo = slotKey === 'horse'
        ? `<div class="pd-horse-info"><span class="pd-horse-label">${item.name}</span><span class="pd-horse-speed tabular">+${item.baseValue}% Tốc chạy</span></div>`
        : '';
      node.innerHTML =
        (showRing ? getGoldOrbitRingSvg() : '') +
        getItemIconSvg(slotKey, item.rarity === 'mythic' ? 'gold' : item.rarity, true) +
        horseInfo +
        lockHtml +
        refHtml +
        setDot +
        cornerTag;
    } else {
      node.innerHTML = `<span class="pd-slot-empty-label">${PAPERDOLL_LABELS[slotKey] || ''}</span>`;
    }
  });

  const btnUnequip = document.getElementById('btn-pd-unequip');
  if (btnUnequip) btnUnequip.classList.toggle('active', state.pdUnequipMode);
  renderPaperdollHero();
}

export function renderPaperdollHero() {
  const pc = document.getElementById('pd-hero-canvas') as HTMLCanvasElement | null;
  if (!pc) return;
  const pctx = pc.getContext('2d');
  const w = pc.width;
  const h = pc.height;
  pctx.clearRect(0, 0, w, h);

  // Original ink-lacquer archway & glowing bronze martial pedestal
  const bg = pctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.52, w * 0.72);
  bg.addColorStop(0, 'rgba(120, 53, 15, 0.32)');
  bg.addColorStop(0.55, 'rgba(28, 19, 14, 0.65)');
  bg.addColorStop(1, 'rgba(11, 8, 6, 0.96)');
  pctx.fillStyle = bg;
  pctx.fillRect(0, 0, w, h);

  // Subtle original mountain silhouette haze inside backdrop
  pctx.fillStyle = 'rgba(245, 205, 106, 0.045)';
  pctx.beginPath();
  pctx.moveTo(0, h * 0.72);
  pctx.lineTo(w * 0.28, h * 0.42);
  pctx.lineTo(w * 0.52, h * 0.58);
  pctx.lineTo(w * 0.78, h * 0.34);
  pctx.lineTo(w, h * 0.66);
  pctx.lineTo(w, h);
  pctx.lineTo(0, h);
  pctx.closePath();
  pctx.fill();

  // Pedestal stone ring under hero feet
  const wep = state.hero && state.hero.equipped ? state.hero.equipped.weapon : null;
  const hasGoldAura = !!(wep && (wep.rarity === 'gold' || wep.rarity === 'mythic' || (wep.refine || 0) >= 7));
  const pedY = h * 0.80;
  pctx.save();
  pctx.strokeStyle = hasGoldAura ? 'rgba(251, 191, 36, 0.62)' : 'rgba(168, 130, 74, 0.38)';
  pctx.lineWidth = hasGoldAura ? 2 : 1.3;
  pctx.beginPath();
  pctx.ellipse(w * 0.5, pedY, 56, 15, 0, 0, Math.PI * 2);
  pctx.stroke();

  const pedGlow = pctx.createRadialGradient(w * 0.5, pedY, 4, w * 0.5, pedY, 58);
  pedGlow.addColorStop(0, hasGoldAura ? 'rgba(251, 191, 36, 0.36)' : 'rgba(217, 119, 6, 0.18)');
  pedGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  pctx.fillStyle = pedGlow;
  pctx.beginPath();
  pctx.ellipse(w * 0.5, pedY, 58, 18, 0, 0, Math.PI * 2);
  pctx.fill();
  pctx.restore();

  if (heroPoses.idle.ready && heroPoses.idle.canvas) {
    const sp = heroPoses.idle;
    const targetH = h * 0.72;
    const aspect = sp.cropW / Math.max(1, sp.cropH);
    const drawH = targetH;
    const drawW = Math.min(w * 0.86, drawH * aspect);
    const finalH = drawW / Math.max(0.1, aspect);
    const dx = Math.round((w - drawW) * 0.5);
    const dy = Math.round(pedY - finalH + 10);
    pctx.drawImage(sp.canvas, sp.cropX, sp.cropY, sp.cropW, sp.cropH, dx, dy, drawW, finalH);
  }
}

export function renderInventory() {
  const h = state.hero;
  const bagGrid = document.getElementById('inv-grid');
  document.getElementById('bag-count').textContent = String(h.bag.length);

  const elT = document.getElementById('inv-tianshi');
  const elL = document.getElementById('inv-lingshi');
  const elF = document.getElementById('inv-fragments');
  if (elT) elT.textContent = String(h.tianShi || 0);
  if (elL) {
    const totalGems = (Object.values(h.lingShi || {}) as any[]).reduce((acc: number, v: any) => acc + (Number(v) || 0), 0);
    elL.textContent = String(totalGems);
  }
  if (elF) {
    const st = ensureHeroStory();
    elF.textContent = `${st.fragments || 0}/3`;
  }

  if (state.selectedBagIndex !== null && !h.bag[state.selectedBagIndex]) {
    state.selectedBagIndex = null;
  }

  const getRarityCls = (it) => {
    if (!it) return '';
    if (it.rarity === 'mythic') return ' rarity-mythic';
    if (it.rarity === 'gold') return ' rarity-gold';
    if (it.rarity === 'purple') return ' rarity-purple';
    if (it.rarity === 'blue') return ' rarity-blue';
    return '';
  };

  // Sync Auto-Sell dropdown
  const selAutoSell = document.getElementById('sel-auto-sell') as HTMLSelectElement | null;
  if (selAutoSell) {
    selAutoSell.value = h.autoSellMode || 'power';
  }

  // Update Selected Bag Item Action Bar
  const selBar = document.getElementById('inv-selected-bar');
  const selNameEl = document.getElementById('inv-sel-name');
  const selSellBtn = document.getElementById('btn-inv-sell-sel');
  const selItem = state.selectedBagIndex !== null ? h.bag[state.selectedBagIndex] : null;
  if (selBar && selNameEl && selSellBtn) {
    if (selItem) {
      const rm = RARITY_META[selItem.rarity] || RARITY_META.white;
      selBar.classList.add('visible');
      selNameEl.textContent = `${selItem.name}${selItem.refine > 0 ? ' (+' + selItem.refine + ')' : ''} (${selItem.slotLabel})`;
      selNameEl.style.color = rm.color;
      selSellBtn.textContent = `Bán (+${selItem.price}B)`;
    } else {
      selBar.classList.remove('visible');
    }
  }

  // Render 48 Bag Slots (8x6)
  bagGrid.innerHTML = '';
  for (let i = 0; i < BAG_CAPACITY; i++) {
    const item = h.bag[i];
    const cell = document.createElement('div');
    cell.setAttribute('data-bag-idx', String(i));
    cell.className = 'item-cell' +
      getRarityCls(item) +
      (item && state.sellMode ? ' sell-mode' : '') +
      (item && state.selectedBagIndex === i ? ' selected-bag' : '');
    if (item) {
      const hasRing = item.rarity === 'gold' || item.rarity === 'mythic';
      cell.innerHTML = (hasRing ? getGoldOrbitRingSvg() : '') +
        getItemIconSvg(item.slot, item.rarity === 'mythic' ? 'gold' : item.rarity) +
        `<span class="cell-tag">${item.slotLabel}</span>` +
        (item.refine > 0 ? `<span class="cell-lines-mark">+${item.refine}</span>` : '');
      cell.addEventListener('mouseenter', e => {
        showTooltip(item, e, false, {
          pinned: state.selectedBagIndex === i,
          source: 'inventory',
          anchorEl: cell
        });
      });
      cell.addEventListener('mousemove', e => {
        if (tooltipAnchorMode === 'inventory') positionTooltip(e);
      });
      cell.addEventListener('mouseleave', () => hideTooltip(false));
      cell.addEventListener('click', e => {
        e.stopPropagation();
        if (state.sellMode) {
          sellBagItem(i);
          return;
        }
        if (state.selectedBagIndex === i) {
          state.selectedBagIndex = null;
          renderInventory();
          showTooltip(item, e, false, { pinned: false, source: 'inventory', anchorEl: cell });
        } else {
          state.selectedBagIndex = i;
          renderInventory();
          const freshCell = bagGrid.querySelector(`.item-cell[data-bag-idx="${i}"]`);
          showTooltip(item, e, false, { pinned: true, source: 'inventory', anchorEl: freshCell || cell });
        }
      });
      cell.addEventListener('dblclick', e => {
        e.stopPropagation();
        if (!state.sellMode) equipItem(i);
      });
      cell.addEventListener('contextmenu', e => {
        e.preventDefault();
        sellBagItem(i);
      });
    }
    bagGrid.appendChild(cell);
  }
}

export function renderAttributes() {
  const h = state.hero;
  const stats = getDerivedStats();
  const sumEl = document.getElementById('attr-summary');

  const activeSetsText = Object.keys(stats.setCounts || {})
    .filter(id => SET_DEFS[id] && stats.setCounts[id] >= 2)
    .map(id => `${SET_DEFS[id].shortName} (${stats.setCounts[id]}/6)`)
    .join(', ') || 'Chưa kích hoạt';

  const rows = [
    ['Môn phái · Hệ', 'Hỏa Vân Môn · Lửa', 'fire'],
    ['Cấp độ · Lực chiến', `Cấp ${h.level} · ${stats.combatPower}`, 'gold'],
    ['Máu (HP)', `${Math.round(h.hp)} / ${stats.maxHp}`, ''],
    ['Năng lượng (MP)', `${Math.round(h.mp)} / ${stats.maxMp}`, ''],
    ['Công vật lý · Công lửa', `${stats.atk} + ${stats.fireDmg} Lửa`, 'fire'],
    ['Giáp · Kháng phép', `${stats.def} · ${stats.elemResPct}%`, ''],
    ['Tỉ lệ chí mạng · ST chí mạng', `${stats.critPct}% · ${stats.critDmgPct}%`, 'gold'],
    ['Xuyên giáp · Giảm hồi chiêu', `${stats.armorPenPct}% · -${stats.cdrPct}% CD`, 'blue'],
    ['Tốc đánh · Tốc chạy', `+${stats.atkSpeedPct}% · +${stats.moveSpeedPct}%`, 'blue'],
    ['Hút máu · Hút năng lượng', `${stats.lifeStealPct}% HP · ${stats.manaStealPct}% MP`, 'blue'],
    ['Bộ trang bị kích hoạt', activeSetsText, 'gold'],
    ['Quái đã tiêu diệt', `${h.kills}`, '']
  ];

  sumEl.innerHTML = rows.map(([k, v, cls]) => `
    <div class="attr-row">
      <span class="attr-key">${k}</span>
      <span class="attr-val tabular ${cls}">${v}</span>
    </div>
  `).join('');

  document.getElementById('stat-points-left').textContent = `Còn dư: ${h.statPoints} điểm`;
  const tabPtsEl = document.getElementById('tab-attr-pts');
  if (tabPtsEl) tabPtsEl.textContent = h.statPoints > 0 ? `(+${h.statPoints})` : '';

  const potList = document.getElementById('potential-list');
  const pots = [
    { key: 'str', name: 'Sức Mạnh', desc: 'Tăng Công vật lý cơ bản' },
    { key: 'dex', name: 'Nhanh Nhẹn', desc: 'Tăng Tỉ lệ chí mạng & Tốc đánh' },
    { key: 'vit', name: 'Thể Lực', desc: 'Tăng Máu & Giáp' },
    { key: 'ene', name: 'Trí Lực', desc: 'Tăng Năng lượng & Công lửa' }
  ];

  potList.innerHTML = '';
  for (const p of pots) {
    const row = document.createElement('div');
    row.className = 'pot-row';
    row.innerHTML = `
      <div>
        <div style="font-weight:700; color:#efe5cf;">${p.name}</div>
        <div style="font-size:10.5px; color:#9e8d76;">${p.desc}</div>
      </div>
      <div class="pot-right">
        <span class="attr-val gold tabular" style="font-size:14px;">${h.potential[p.key]}</span>
        <button class="plus-btn" type="button" ${h.statPoints <= 0 ? 'disabled' : ''}>+</button>
      </div>
    `;
    row.querySelector('.plus-btn').addEventListener('click', () => {
      if (h.statPoints <= 0) return;
      h.statPoints--;
      h.potential[p.key]++;
          invalidateStats();
      Sound.equip();
      renderAttributes();
      hooks.updateHUD();
      hooks.saveGame();
    });
    potList.appendChild(row);
  }
}

export function upgradeSkill(skillKey) {
  const h = state.hero;
  const sk = SKILLS[skillKey];
  if (!sk) return;
  if (!h.skillLevels) h.skillLevels = { q: 1, w: 1, e: 1, r: 1, f: 1, g: 1 };
  const curLv = h.skillLevels[skillKey] || 1;
  if ((h.skillPoints || 0) <= 0 || curLv >= sk.maxLv) return;

  h.skillPoints--;
  h.skillLevels[skillKey] = curLv + 1;
  Sound.equip();
  pushLog(`Lĩnh ngộ thành công [${sk.name} → Cấp ${curLv + 1}]!`, 'gold');
  renderSkills();
  renderAttributes();
  hooks.updateHUD();
  hooks.saveGame();
}


let selectedSkillNode = 'q';


export function buildSkillTreeBackdropSvg() {
  return `
    <svg class="sk-ink-bg" viewBox="0 0 380 312" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="skInkSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3c3328"/>
          <stop offset="48%" stop-color="#28211a"/>
          <stop offset="100%" stop-color="#14100d"/>
        </linearGradient>
        <radialGradient id="skInkSun" cx="72%" cy="22%" r="42%">
          <stop offset="0%" stop-color="rgba(245, 190, 96, 0.24)"/>
          <stop offset="100%" stop-color="rgba(245, 190, 96, 0)"/>
        </radialGradient>
      </defs>
      <rect width="380" height="312" fill="url(#skInkSky)"/>
      <rect width="380" height="312" fill="url(#skInkSun)"/>
      <path d="M0 175 L54 108 L108 152 L176 76 L246 138 L314 88 L380 148 L380 312 L0 312 Z" fill="rgba(18, 14, 11, 0.56)"/>
      <path d="M0 226 L68 164 L132 204 L212 138 L286 196 L352 156 L380 184 L380 312 L0 312 Z" fill="rgba(14, 11, 8, 0.72)"/>
      <path d="M0 264 Q95 232 190 258 T380 246 L380 312 L0 312 Z" fill="rgba(9, 7, 5, 0.82)"/>
      <ellipse cx="190" cy="176" rx="170" ry="22" fill="rgba(232, 212, 174, 0.07)"/>
      <ellipse cx="95" cy="96" rx="88" ry="14" fill="rgba(245, 224, 178, 0.06)"/>
    </svg>
  `;
}

export function buildSkillTreeArrowsSvg() {
  // Crisp orthogonal connectors linking Q -> W -> E -> R and Q -> F -> G -> R
  return `
    <svg class="sk-tree-arrows" viewBox="0 0 380 312" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <marker id="skArrowHead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 1 1 L 9 5 L 1 9 z" fill="#f3e5c8" stroke="#18120c" stroke-width="0.9"/>
        </marker>
      </defs>
      <g fill="none" stroke="#18120c" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round">
        <path d="M112 72 L112 94"/>
        <path d="M112 152 L112 172"/>
        <path d="M138 46 L248 46 L248 94"/>
        <path d="M248 152 L248 172"/>
        <path d="M112 230 L112 274 L146 274"/>
        <path d="M248 230 L248 274 L214 274"/>
      </g>
      <g fill="none" stroke="#efe1c0" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
        <path d="M112 72 L112 93" marker-end="url(#skArrowHead)"/>
        <path d="M112 152 L112 171" marker-end="url(#skArrowHead)"/>
        <path d="M138 46 L248 46 L248 93" marker-end="url(#skArrowHead)"/>
        <path d="M248 152 L248 171" marker-end="url(#skArrowHead)"/>
        <path d="M112 230 L112 274 L145 274" marker-end="url(#skArrowHead)"/>
        <path d="M248 230 L248 274 L215 274" marker-end="url(#skArrowHead)"/>
      </g>
    </svg>
  `;
}

export function renderSkills() {
  const treeEl = document.getElementById('skill-tree-stage');
  const detailEl = document.getElementById('skill-detail-box');
  if (!treeEl || !detailEl) return;
  const h = state.hero;
  const stats = getDerivedStats();
  const cdrFactor = 1 - (stats.cdrPct || 0) / 100;
  const pts = h.skillPoints || 0;
  document.getElementById('skill-points-left').textContent = `${pts} điểm`;

  if (!h.secretBook) h.secretBook = { level: 1, exp: 0, precept: 'q' };
  const sb = h.secretBook;
  const mLv = clamp(sb.level || 1, 1, 10);

  // Render Ink-Wash Mountain Skill Tree
  treeEl.innerHTML =
    buildSkillTreeBackdropSvg() +
    buildSkillTreeArrowsSvg() +
    `<span class="sk-branch-label" style="left:16px; top:12px;">Hỏa Kiếm Đường</span>` +
    `<span class="sk-branch-label" style="left:212px; top:12px;">Tâm Pháp</span>`;

  for (const nodeDef of SKILL_TREE_NODES) {
    const key = nodeDef.key;
    const sk = SKILLS[key];
    const lv = getSkillLevel(key);
    const isBuffActive = sk.category === 'buff' && h.buffs && h.buffs[key] > 0;
    const isMainSelected = (key === 'q' || key === 'w') && state.activeSkill === key;
    const isNodeSelected = selectedSkillNode === key;
    const canUp = pts > 0 && lv < sk.maxLv;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sk-node' +
      (nodeDef.styleCls ? ` ${nodeDef.styleCls}` : '') +
      (isNodeSelected ? ' selected' : '') +
      (isMainSelected ? ' sk-is-active' : '') +
      (isBuffActive ? ' sk-buff-on' : '');
    btn.style.left = `${(nodeDef.x / 380) * 100}%`;
    btn.style.top = `${(nodeDef.y / 312) * 100}%`;
    btn.title = `${sk.name} (${key.toUpperCase()}) · Cấp ${lv}/${sk.maxLv}`;
    btn.innerHTML = `
      <span class="sk-key-badge">${key.toUpperCase()}</span>
      ${sk.svg}
      <span class="sk-node-lv tabular">${lv}/${sk.maxLv}</span>
      ${canUp ? '<span class="sk-node-up-mark">+</span>' : ''}
    `;
    btn.addEventListener('click', () => {
      selectedSkillNode = key;
      renderSkills();
    });
    btn.addEventListener('dblclick', () => {
      hooks.setActiveSkill(key, true);
      selectedSkillNode = key;
      renderSkills();
    });
    treeEl.appendChild(btn);
  }

  // Top-Right Capstone Medallion: Mật Tịch Hỏa Vân Chân Kinh
  const manBtn = document.createElement('button');
  manBtn.type = 'button';
  manBtn.className = 'sk-node-manual' + (selectedSkillNode === 'manual' ? ' selected' : '');
  manBtn.style.left = `${(330 / 380) * 100}%`;
  manBtn.style.top = `${(46 / 312) * 100}%`;
  manBtn.title = `Mật Tịch: Hỏa Vân Chân Kinh · Thành ${mLv}/10`;
  manBtn.innerHTML = `
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4h11a3 3 0 0 1 3 3v12H8a3 3 0 0 0-3 3V4z" fill="#b45309" stroke="#fde68a" stroke-width="1.4"/>
      <path d="M9 9h6M9 13h5" stroke="#fef08a" stroke-width="1.4" stroke-linecap="round"/>
    </svg>
    <span class="sk-manual-cap tabular">${mLv}/10</span>
  `;
  manBtn.addEventListener('click', () => {
    selectedSkillNode = 'manual';
    renderSkills();
  });
  treeEl.appendChild(manBtn);

  // Render Selected Node Detail & Upgrade Drawer
  if (selectedSkillNode === 'manual') {
    const mNext = getManualExpNext(mLv);
    const mPct = mLv >= 10 ? 100 : clamp(((sb.exp || 0) / mNext) * 100, 0, 100);
    const curP = sb.precept || 'q';
    detailEl.innerHTML = `
      <div class="sk-head">
        <span class="sk-name">Mật Tịch: Hỏa Vân Chân Kinh</span>
        <span class="sk-lv tabular">Thành ${mLv}/10</span>
      </div>
      <div class="story-bar-track" style="height:6px;">
        <div class="story-bar-fill" style="width:${mPct.toFixed(1)}%;"></div>
      </div>
      <div class="sk-meta tabular">
        <span>${mLv >= 10 ? 'Đã Viên Mãn' : `Tu luyện: ${sb.exp || 0}/${mNext}`}</span>
        <span>·</span>
        <span style="color:#f5cd6a;">+${mLv * 6} Công vật lý · +${mLv * 8} Công lửa · +${mLv * 35} Máu · +${mLv}% Chí mạng</span>
      </div>
      <div style="font-size:10.5px; color:#fbbf24; font-weight:700;">Yếu Quyết Đang Dán (chọn 1 trong 3):</div>
      <div class="manual-precept-row">
        ${Object.values(SECRET_MANUAL_PRECEPTS).map(pr => `
          <button type="button" class="precept-btn ${curP === pr.id ? 'active' : ''}" data-precept="${pr.id}">
            <strong>${pr.name}</strong>
            <span>${pr.desc}</span>
          </button>
        `).join('')}
      </div>
    `;
    detailEl.querySelectorAll('[data-precept]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pk = btn.getAttribute('data-precept');
        if (!SECRET_MANUAL_PRECEPTS[pk]) return;
        h.secretBook.precept = pk;
        Sound.equip();
        pushLog(`Đã dán Yếu Quyết [${SECRET_MANUAL_PRECEPTS[pk].name}] vào Mật Tịch!`, 'gold');
        renderSkills();
        renderAttributes();
        hooks.saveGame();
      });
    });
    return;
  }

  const curKey = SKILLS[selectedSkillNode] ? selectedSkillNode : 'q';
  const sk = SKILLS[curKey];
  const nodeInfo = SKILL_TREE_NODES.find(n => n.key === curKey);
  const lv = getSkillLevel(curKey);
  const effCd = sk.cd > 0 ? Math.max(sk.category === 'buff' ? 2.0 : 0.4, sk.cd * cdrFactor) : 0;
  const dur = getSkillDuration(curKey);
  const isBuffActive = sk.category === 'buff' && h.buffs && h.buffs[curKey] > 0;
  const isSelected = (curKey === 'q' || curKey === 'w') && state.activeSkill === curKey;

  const cdTag = sk.category === 'spam'
    ? `<span class="m-spam">Hồi chiêu: 0s</span>`
    : `<span class="m-cd">Hồi chiêu: ${effCd.toFixed(1)}s</span>`;
  const durTag = dur > 0 ? `<span>·</span><span class="m-dur">Duy trì: ${dur.toFixed(0)}s</span>` : '';
  const actLabel = sk.category === 'buff'
    ? (isBuffActive ? `Đang bật (${h.buffs[curKey].toFixed(0)}s)` : `Kích hoạt (${curKey.toUpperCase()})`)
    : (curKey === 'e' || curKey === 'r' ? `Thi triển (${curKey.toUpperCase()})` : (isSelected ? 'Đang chọn chính' : `Chọn chiêu (${curKey.toUpperCase()})`));

  detailEl.innerHTML = `
    <div class="sk-head">
      <span class="sk-name">${sk.name} (${curKey.toUpperCase()})</span>
      <span class="sk-lv tabular">Cấp ${lv}/${sk.maxLv}</span>
    </div>
    <div class="sk-meta tabular">
      <span>${nodeInfo ? nodeInfo.branch : ''}</span>
      <span>·</span>
      <span class="m-mp">${sk.mpCost} Linh Nguyên</span>
      <span>·</span>
      ${cdTag}
      ${durTag}
    </div>
    <div class="sk-desc">${getSkillEffectDesc(curKey, lv)}</div>
    <div class="sk-actions">
      <button class="sk-btn sk-btn-use" type="button">${actLabel}</button>
      <button class="sk-btn sk-btn-up" type="button" ${pts <= 0 || lv >= sk.maxLv ? 'disabled' : ''}>
        ${lv >= sk.maxLv ? 'Đã tối đa' : 'Lĩnh Ngộ +1'}
      </button>
    </div>
  `;

  detailEl.querySelector('.sk-btn-use').addEventListener('click', () => {
    hooks.setActiveSkill(curKey, true);
    renderSkills();
  });
  detailEl.querySelector('.sk-btn-up').addEventListener('click', () => upgradeSkill(curKey));
}


let activeCharTab = 'equip';

export function setCharTab(tab) {
  activeCharTab = tab === 'attr' ? 'attr' : 'equip';
  const tabEquip = document.getElementById('tab-char-equip');
  const tabAttr = document.getElementById('tab-char-attr');
  const paneEquip = document.getElementById('char-pane-equip');
  const paneAttr = document.getElementById('char-pane-attr');
  if (tabEquip) {
    tabEquip.classList.toggle('active', activeCharTab === 'equip');
    tabEquip.setAttribute('aria-selected', String(activeCharTab === 'equip'));
  }
  if (tabAttr) {
    tabAttr.classList.toggle('active', activeCharTab === 'attr');
    tabAttr.setAttribute('aria-selected', String(activeCharTab === 'attr'));
  }
  if (paneEquip) paneEquip.classList.toggle('active', activeCharTab === 'equip');
  if (paneAttr) paneAttr.classList.toggle('active', activeCharTab === 'attr');
  hideTooltip(true);
  if (activeCharTab === 'equip') renderPaperdoll();
  else renderAttributes();
}

export function renderCharacterPanel() {
  renderPaperdoll();
  renderAttributes();
}


let activeForgeTab = 'refine';
let selectedSocketGemId = 'fire';

export function closeNpcWindows() {
  ['win-shop', 'win-forge', 'win-worldmap', 'win-story', 'win-city-npc'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  });
}

export function renderWorldMapModal() {
  const locEl = document.getElementById('worldmap-cur-loc');
  const gridEl = document.getElementById('worldmap-cards');
  if (!gridEl) return;
  const curDef = getCurrentMapDef();
  if (locEl) locEl.textContent = `${curDef.name} (${curDef.recLevel})`;

  gridEl.innerHTML = '';
  for (const mapId of ['thien_do', 'moc_khe', 'xich_diem', 'tang_kiem', 'huyet_nguc', 'bang_phong', 'thien_ma']) {
    const m = WORLD_MAPS[mapId];
    const isCur = worldState.activeMapId === mapId;
    const travelCost = m.travelCost || 0;
    const card = document.createElement('div');
    card.className = 'map-card' + (isCur ? ' current-map' : '');
    card.innerHTML = `
      <img class="map-card-thumb" src="${m.thumb}" alt="${m.name}" />
      <div class="map-card-title">${m.name}</div>
      <div class="map-card-meta">
        <strong style="color:#fde047;">${m.recLevel}</strong> · ${m.safeName}<br/>
        ${m.desc}
      </div>
      <div class="map-card-drops">✦ ${m.isCity ? 'Tiện ích' : 'Rơi'}: ${m.dropsText}</div>
      <button type="button" class="map-card-btn" ${isCur ? 'disabled' : ''}>
        ${isCur ? '✓ Đang ở bản đồ này' : `Xa Phu Dịch Chuyển (${travelCost > 0 ? travelCost + ' Bạc' : 'Miễn phí'})`}
      </button>
    `;
    const btn = card.querySelector('button');
    if (!isCur) {
      btn.addEventListener('click', () => {
        if (travelCost > 0 && state.hero.silver < travelCost) {
          pushLog(`Cần ${travelCost} Bạc lộ phí Xa Phu tới ${m.name}!`, 'warn');
          return;
        }
        if (travelCost > 0) state.hero.silver -= travelCost;
        closeNpcWindows();
        hooks.switchMap(mapId, { keepPos: false, silent: false });
      });
    }
    gridEl.appendChild(card);
  }
}

export function openWorldMapModal() {
  Sound.equip();
  closeNpcWindows();
  renderWorldMapModal();
  const el = document.getElementById('win-worldmap');
  if (el) el.classList.add('open');
}

export function renderStoryModal() {
  const sumEl = document.getElementById('story-summary-bar');
  const listEl = document.getElementById('story-chapter-list');
  if (!listEl) return;
  const st = ensureHeroStory();
  const curChapter = st.completed ? STORY_CHAPTERS.length : Math.min(st.chapter || 0, STORY_CHAPTERS.length);
  if (sumEl) {
    sumEl.innerHTML = `
      <span>Danh hiệu: <strong style="color:#fde047;">${getHeroTitle()}</strong></span>
      <span>Mảnh Sơn Hà Xã Tắc: <strong style="color:#38bdf8;">${st.fragments || 0} / 3</strong></span>
      <span>Tiến độ: <strong style="color:#86efac;">${curChapter} / ${STORY_CHAPTERS.length} Hồi</strong></span>
    `;
  }

  listEl.innerHTML = '';
  STORY_CHAPTERS.forEach((ch, idx) => {
    const isDone = st.completed || idx < curChapter;
    const isCur = !st.completed && idx === curChapter;
    const prog = isCur ? getStoryChapterStatus(idx) : { done: isDone, pct: isDone ? 100 : 0, text: `${ch.nameA} ${isDone ? ch.goalA : 0}/${ch.goalA}${ch.kindB ? ` · ${ch.nameB} ${isDone ? ch.goalB : 0}/${ch.goalB}` : ''}${ch.needRefine3 ? ` · Cường hóa +3` : ''}${ch.needScrolls ? ` · Mật Thư ${isDone ? ch.needScrolls : 0}/${ch.needScrolls}` : ''}` };
    const mapDef = WORLD_MAPS[ch.mapId] || WORLD_MAPS.moc_khe;

    const card = document.createElement('div');
    card.className = 'story-chapter-card' + (isCur ? ' active' : (isDone ? ' done' : ''));
    const statusTxt = isDone
      ? '✓ Đã hoàn thành'
      : (isCur ? (prog.done ? '★ Sẵn sàng nhận thưởng' : `Đang làm (${Math.round(prog.pct)}%)`) : 'Chưa mở');

    card.innerHTML = `
      <div class="story-ch-head">
        <span class="story-ch-title">${ch.title}</span>
        <span class="story-ch-status" style="${isDone ? 'color:#4ade80;' : (isCur && prog.done ? 'color:#fde047;' : '')}">${statusTxt}</span>
      </div>
      <div class="story-ch-lore">“${ch.lore}”</div>
      <div class="story-ch-req">Mục tiêu (${mapDef.shortName}): <strong>${prog.text}</strong></div>
      <div class="story-ch-rew">Thưởng: ${ch.rewardText}</div>
      ${isCur ? `
        <div class="story-ch-actions">
          ${prog.done
            ? `<button type="button" class="mini-btn" data-act="claim" style="border-color:#4ade80; color:#86efac;">★ Nhận Thưởng Hồi ${idx + 1}</button>`
            : `<button type="button" class="mini-btn" data-act="go">▸ Tự Dẫn Đường Nhiệm Vụ</button>`}
        </div>
      ` : ''}
    `;
    const claimBtn = card.querySelector('[data-act="claim"]');
    if (claimBtn) claimBtn.addEventListener('click', () => claimStoryChapter());
    const goBtn = card.querySelector('[data-act="go"]');
    if (goBtn) {
      goBtn.addEventListener('click', () => {
        closeNpcWindows();
        navigateToStoryObjective();
      });
    }
    listEl.appendChild(card);
  });
}

export function openStoryModal() {
  Sound.equip();
  closeNpcWindows();
  renderStoryModal();
  const el = document.getElementById('win-story');
  if (el) el.classList.add('open');
}

export function openNpcWindow(kind) {
  Sound.equip();
  closeNpcWindows();
  if (kind === 'apothecary') {
    renderShopModal();
    document.getElementById('win-shop').classList.add('open');
  } else if (kind === 'blacksmith') {
    renderForgeModal();
    document.getElementById('win-forge').classList.add('open');
  } else if (kind === 'xaphu') {
    openWorldMapModal();
  } else if (kind === 'story_elder') {
    openStoryModal();
  } else if (kind === 'warehouse' || kind === 'innkeeper' || kind === 'sect_master' || kind === 'arena_master') {
    openCityNpcModal(kind);
  }
}

export function buyPotionBatch(type, count, unitPrice) {
  const total = unitPrice * count;
  if (state.hero.silver < total) {
    pushLog(`Cần ${total} Bạc để mua ${count} bình dược phẩm!`, 'warn');
    return;
  }
  state.hero.silver -= total;
  if (type === 'hp') state.hero.hpPotions += count;
  else if (type === 'mp') state.hero.mpPotions += count;
  else if (type === 'rejuv') state.hero.rejuvPotions = (state.hero.rejuvPotions || 0) + count;
  else if (type === 'pill') state.hero.pillPotions = (state.hero.pillPotions || 0) + count;
  Sound.coin();
  renderShopModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function renderShopModal() {
  const silverEl = document.getElementById('shop-silver');
  const listEl = document.getElementById('shop-item-list');
  if (!silverEl || !listEl) return;
  const h = state.hero;
  silverEl.textContent = `${h.silver} Bạc`;

  const catalog = [
    { type: 'hp', name: 'Huyết Hoàn Đan', desc: `Hồi 55% Sinh lực · Đang có: ${h.hpPotions}`, price: 30, color: '#fca5a5' },
    { type: 'mp', name: 'Linh Tuyền Đan', desc: `Hồi 60% Nội lực · Đang có: ${h.mpPotions}`, price: 25, color: '#93c5fd' },
    { type: 'rejuv', name: 'Tử Hà Linh Lộ', desc: `Hồi 50% Sinh & Nội lực · Đang có: ${h.rejuvPotions || 0}`, price: 50, color: '#e879f9' },
    { type: 'pill', name: 'Kim Đan Dược', desc: `Hồi 100% HP & +18% Công/Thủ (20s) · Có: ${h.pillPotions || 0}`, price: 80, color: '#fde047' }
  ];

  listEl.innerHTML = '';
  for (const item of catalog) {
    const row = document.createElement('div');
    row.className = 'npc-row';
    row.innerHTML = `
      <div class="npc-row-info">
        <div class="npc-row-title" style="color:${item.color};">${item.name}</div>
        <div class="npc-row-desc">${item.desc}</div>
      </div>
      <div class="npc-row-actions">
        <button class="mini-btn" type="button" data-buy="1">x1 (${item.price}B)</button>
        <button class="mini-btn" type="button" data-buy="5">x5 (${item.price * 5}B)</button>
      </div>
    `;
    row.querySelector('[data-buy="1"]').addEventListener('click', () => buyPotionBatch(item.type, 1, item.price));
    row.querySelector('[data-buy="5"]').addEventListener('click', () => buyPotionBatch(item.type, 5, item.price));
    listEl.appendChild(row);
  }
}

export function buyTianShi(qty) {
  const cost = qty * 45;
  if (state.hero.silver < cost) {
    pushLog(`Cần ${cost} Bạc để mua ${qty} Thiên Thạch!`, 'warn');
    return;
  }
  state.hero.silver -= cost;
  state.hero.tianShi = (state.hero.tianShi || 0) + qty;
  Sound.coin();
  pushLog(`Đã mua +${qty} Thiên Thạch (${cost} Bạc).`, 'blue');
  renderInventory();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function getForgeCraftTier() {
  const h = state.hero;
  const mapTierById = {
    moc_khe: 4,
    xich_diem: 7,
    tang_kiem: 8,
    huyet_nguc: 9,
    bang_phong: 11,
    thien_ma: 13
  };
  let highestGearTier = 3;
  for (const k of VALID_EQUIP_SLOTS) {
    const it = h.equipped[k];
    if (it && (it.tier || 1) > highestGearTier) highestGearTier = it.tier;
  }
  for (const it of h.bag) {
    if (it && (it.tier || 1) > highestGearTier) highestGearTier = it.tier;
  }
  const lvTier = Math.ceil(h.level / 3) + 2;
  const mapTier = mapTierById[worldState.activeMapId] || 4;
  return clamp(Math.max(lvTier, mapTier, highestGearTier), 3, 13);
}


const forgeCustomCfg = {
  setId: 'phan_thien',
  slot: 'weapon',
  opts: ['atk', 'fireDmg', 'critDmgPct', 'armorPenPct']
};


export function craftCustomSetItem() {
  const h = state.hero;
  if (h.bag.length >= BAG_CAPACITY) {
    pushLog(`Hành trang đã đầy (${BAG_CAPACITY}/${BAG_CAPACITY}), không thể nhận trang bị đúc!`, 'warn');
    return;
  }
  const uniqueOpts = new Set(forgeCustomCfg.opts);
  if (uniqueOpts.size < 4) {
    pushLog('Hãy chọn 4 dòng chỉ số khác nhau trước khi đúc!', 'warn');
    return;
  }
  if (h.silver < FORGE_CUSTOM_COST) {
    pushLog(`Cần ${FORGE_CUSTOM_COST} Bạc để đúc bộ tự chọn option!`, 'warn');
    return;
  }
  h.silver -= FORGE_CUSTOM_COST;
  const craftTier = Math.max(forgeCustomCfg.setId === 'tang_kiem' ? 4 : 3, getForgeCraftTier());
  const eq = generateCustomSetItem(forgeCustomCfg.setId, forgeCustomCfg.slot, forgeCustomCfg.opts, craftTier);
  h.bag.push(eq);
  Sound.dropGold();
  const optSummary = eq.affixes.map(a => `${a.label} +${a.value}${a.suffix}`).join(' · ');
  pushLog(`⚒ Đúc tự chọn thành công [Truyền Thế] ${eq.name} (Bậc ${eq.tier}): ${optSummary} — đã cất vào Hành Trang (F3)!`, 'mythic');
  renderInventory();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function craftFromBlacksmith(recipe) {
  const h = state.hero;
  if (recipe.id === 'buy_ts_5') {
    buyTianShi(5);
    return;
  }
  if (h.bag.length >= BAG_CAPACITY) {
    pushLog(`Hành trang đã đầy (${BAG_CAPACITY}/${BAG_CAPACITY}), không thể nhận trang bị đúc!`, 'warn');
    return;
  }
  if (h.silver < recipe.cost) {
    pushLog(`Cần ${recipe.cost} Bạc để đúc ${recipe.name}!`, 'warn');
    return;
  }
  h.silver -= recipe.cost;
  const craftTier = getForgeCraftTier();
  let eq;
  if (recipe.setId && SET_DEFS[recipe.setId]) {
    const minTier = recipe.setId === 'tang_kiem' ? 4 : 3;
    eq = generateSetItem(recipe.setId, Math.max(minTier, craftTier));
    Sound.dropGold();
  } else if (recipe.id === 'gold_wep') {
    eq = generateHoangKimWeapon(craftTier);
    Sound.dropGold();
  } else if (recipe.id === 'purple_eq') {
    eq = generateEquipment(craftTier, 'purple');
    Sound.dropBlue();
  } else {
    eq = generateEquipment(Math.max(2, craftTier - 1), Math.random() < 0.42 ? 'purple' : 'blue');
    Sound.dropBlue();
  }
  h.bag.push(eq);
  const rm = RARITY_META[eq.rarity] || RARITY_META.blue;
  pushLog(`⚒ Thợ Rèn đúc thành công [${rm.name}] ${eq.name} (Bậc ${eq.tier}) — đã cất vào Hành Trang (F3)!`, rm.logCls || 'gold');
  renderInventory();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

// Thiên Thạch Refining (+1 -> +12) with Blessing Pity (No Gear Break/Downgrade!)
export function refineEquippedSlot(slotKey) {
  const h = state.hero;
  const item = h.equipped[slotKey];
  if (!item) return;
  const curLv = item.refine || 0;
  if (curLv >= MAX_REFINE_LV) {
    pushLog(`[${item.name}] đã đạt cường hóa tối đa +${MAX_REFINE_LV}!`, 'gold');
    return;
  }
  const cfg = getRefineStepConfig(curLv);
  if (h.silver < cfg.silver) {
    pushLog(`Cần ${cfg.silver} Bạc để cường hóa lên +${cfg.nextLv}!`, 'warn');
    return;
  }
  if ((h.tianShi || 0) < cfg.tianShi) {
    pushLog(`Cần ${cfg.tianShi} Thiên Thạch (hiện có ${h.tianShi || 0}). Hãy phân giải đồ hoặc mua tại Thợ Rèn!`, 'warn');
    return;
  }
  h.silver -= cfg.silver;
  h.tianShi -= cfg.tianShi;

  const pity = item.blessPct || 0;
  const finalRate = clamp(cfg.baseRate + pity, 10, 100);
  const roll = Math.random() * 100;

  if (roll < finalRate) {
    item.refine = cfg.nextLv;
    item.blessPct = 0;
    const inc = item.baseStat.endsWith('Pct') ? 2 : (cfg.nextLv >= 7 ? 9 : 6);
    item.baseValue += inc;
    Sound.dropGold();
    const rm = RARITY_META[item.rarity] || RARITY_META.blue;
    let bonusMsg = '';
    if (item.refine === 7) bonusMsg = ' ✦ KÍCH HOẠT HÀO QUANG +7 (+4% Công · +70 HP)!';
    if (item.refine === 10) bonusMsg = ' ★ KÍCH HOẠT THẦN QUANG +10 (+8% Bạo Thương · +4% Xuyên Giáp)!';
    pushLog(`⚒ Cường Hóa THÀNH CÔNG [${item.name} +${item.refine}] (${item.baseLabel} → +${item.baseValue})!${bonusMsg}`, item.refine >= 7 ? 'hoangkim' : (rm.logCls || 'blue'));
    if (item.refine >= 3) {
      const st = ensureHeroStory();
      st.refined3 = true;
      renderStoryTracker();
    }
  } else {
    item.blessPct = Math.min(85, pity + 12);
    Sound.equip();
    pushLog(`⚒ Cường hóa [${item.name}] lên +${cfg.nextLv} chưa thành công (không mất đồ · Chúc Phúc tăng thành +${item.blessPct}%).`, 'warn');
  }
  renderPaperdoll();
  renderInventory();
  renderAttributes();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function socketGemToSlot(slotKey, gemId) {
  const h = state.hero;
  const item = h.equipped[slotKey];
  const gem = LING_SHI_DEFS[gemId];
  if (!item || !gem) return;
  if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
  if ((h.lingShi[gemId] || 0) <= 0) {
    pushLog(`Bạn không còn [${gem.name}] trong túi! Hãy săn Boss để thu thập thêm.`, 'warn');
    return;
  }
  if (item.socketGem && LING_SHI_DEFS[item.socketGem]) {
    h.lingShi[item.socketGem] = (h.lingShi[item.socketGem] || 0) + 1;
  }
  h.lingShi[gemId]--;
  item.socketGem = gemId;
  invalidateStats();
  Sound.dropBlue();
  pushLog(`◆ Đã khảm [${gem.name}] (${gem.desc}) vào [${item.name}]!`, 'blue');
  renderPaperdoll();
  renderInventory();
  renderAttributes();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function unsocketGemFromSlot(slotKey) {
  const h = state.hero;
  const item = h.equipped[slotKey];
  if (!item || !item.socketGem || !LING_SHI_DEFS[item.socketGem]) return;
  if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
  const oldGem = LING_SHI_DEFS[item.socketGem];
  h.lingShi[item.socketGem] = (h.lingShi[item.socketGem] || 0) + 1;
  delete item.socketGem;
  Sound.equip();
  pushLog(`Đã tháo [${oldGem.name}] khỏi [${item.name}] về túi.`, 'gold');
  renderPaperdoll();
  renderInventory();
  renderAttributes();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function salvageLowItems() {
  const h = state.hero;
  const kept = [];
  let salvagedCount = 0;
  let gainedTs = 0;
  for (const it of h.bag) {
    if (it.locked || it.rarity === 'mythic' || it.setId) {
      kept.push(it);
      continue;
    }
    salvagedCount++;
    gainedTs += it.rarity === 'gold' ? 3 : (it.rarity === 'purple' ? 2 : 1);
  }
  if (salvagedCount === 0) {
    pushLog('Không có trang bị thường/tinh/linh/tuyệt phẩm mở khóa nào trong hành trang để phân giải.', 'warn');
    return;
  }
  h.bag = kept;
  h.tianShi = (h.tianShi || 0) + gainedTs;
  state.selectedBagIndex = null;
  Sound.coin();
  pushLog(`⚒ Đã phân giải ${salvagedCount} món trang bị → nhận +${gainedTs} Thiên Thạch!`, 'blue');
  renderInventory();
  renderForgeModal();
  hooks.updateHUD();
  hooks.saveGame();
}

export function setForgeTab(tab) {
  activeForgeTab = tab;
  const panes = { refine: 'forge-pane-refine', socket: 'forge-pane-socket', craft: 'forge-pane-craft' };
  const tabs = { refine: 'tab-forge-refine', socket: 'tab-forge-socket', craft: 'tab-forge-craft' };
  for (const k of Object.keys(panes)) {
    const pEl = document.getElementById(panes[k]);
    const tEl = document.getElementById(tabs[k]);
    if (pEl) pEl.style.display = (k === tab) ? 'block' : 'none';
    if (tEl) tEl.classList.toggle('active', k === tab);
  }
  renderForgeModal();
}

export function renderForgeModal() {
  const silverEl = document.getElementById('forge-silver');
  const tsEl = document.getElementById('forge-tianshi');
  const craftEl = document.getElementById('forge-craft-list');
  const refineEl = document.getElementById('forge-refine-list');
  const gemBarEl = document.getElementById('forge-gem-bar');
  const socketEl = document.getElementById('forge-socket-list');
  if (!silverEl || !craftEl || !refineEl) return;
  const h = state.hero;
  silverEl.textContent = `${h.silver} Bạc`;
  if (tsEl) tsEl.textContent = String(h.tianShi || 0);

  const craftTier = getForgeCraftTier();
  const customBoxEl = document.getElementById('forge-custom-box');
  if (customBoxEl) {
    const customTier = Math.max(forgeCustomCfg.setId === 'tang_kiem' ? 4 : 3, craftTier);
    const affixPool = getCustomAffixPool();
    const setKeys = Object.keys(SET_DEFS);
    const slotOptions = [
      { key: 'weapon', label: 'Vũ khí' },
      { key: 'helm', label: 'Nón' },
      { key: 'armor', label: 'Áo' },
      { key: 'pants', label: 'Quần' },
      { key: 'pendant', label: 'Ngọc Bội' },
      { key: 'amulet', label: 'Dây Chuyền' },
      { key: 'random', label: 'Ngẫu nhiên (1 trong 6 món)' }
    ];
    const optCounts = {};
    for (const k of forgeCustomCfg.opts) optCounts[k] = (optCounts[k] || 0) + 1;
    const hasDup = (Object.values(optCounts) as number[]).some(c => c > 1);
    const canAffordCustom = h.silver >= FORGE_CUSTOM_COST;

    const setSelectHtml = setKeys.map(k => {
      const s = SET_DEFS[k];
      return `<option value="${k}" ${forgeCustomCfg.setId === k ? 'selected' : ''}>${s.name}</option>`;
    }).join('');
    const slotSelectHtml = slotOptions.map(o =>
      `<option value="${o.key}" ${forgeCustomCfg.slot === o.key ? 'selected' : ''}>${o.label}</option>`
    ).join('');
    const optFieldsHtml = forgeCustomCfg.opts.map((curKey, idx) => {
      const isDup = optCounts[curKey] > 1;
      const optsHtml = affixPool.map(def => {
        const r = getAffixTierRange(def, customTier);
        return `<option value="${def.key}" ${curKey === def.key ? 'selected' : ''}>${def.label} (+${r.min}~${r.max}${def.suffix})</option>`;
      }).join('');
      return `
        <div class="forge-custom-field">
          <label>Dòng ${idx + 1}</label>
          <select class="forge-custom-sel ${isDup ? 'dup' : ''}" data-custom-opt="${idx}">${optsHtml}</select>
        </div>
      `;
    }).join('');

    customBoxEl.innerHTML = `
      <div class="forge-custom-head">
        <span class="forge-custom-title">✦ Đúc Bộ Tự Chọn Option (Bậc ${customTier})</span>
        <span class="forge-custom-sub">Truyền Thế · 4 dòng tự chọn</span>
      </div>
      <div class="forge-custom-grid">
        <div class="forge-custom-field">
          <label>Chọn Bộ</label>
          <select id="sel-custom-set" class="forge-custom-sel">${setSelectHtml}</select>
        </div>
        <div class="forge-custom-field">
          <label>Chọn Món</label>
          <select id="sel-custom-slot" class="forge-custom-sel">${slotSelectHtml}</select>
        </div>
        ${optFieldsHtml}
      </div>
      <div class="forge-custom-foot">
        <span class="forge-custom-note ${hasDup ? 'err' : ''}">${hasDup ? '⚠ Có dòng bị trùng — hãy chọn 4 chỉ số khác nhau' : `Giá đúc tự chọn: ${FORGE_CUSTOM_COST} Bạc`}</span>
        <button id="btn-craft-custom-set" class="btn-jx" type="button" style="padding:5px 12px; font-size:11.5px;" ${(hasDup || !canAffordCustom) ? 'disabled' : ''}>Đúc ngay (${FORGE_CUSTOM_COST}B)</button>
      </div>
    `;

    const setSel = document.getElementById('sel-custom-set') as HTMLSelectElement | null;
    const slotSel = document.getElementById('sel-custom-slot') as HTMLSelectElement | null;
    if (setSel) setSel.addEventListener('change', () => { forgeCustomCfg.setId = setSel.value; renderForgeModal(); });
    if (slotSel) slotSel.addEventListener('change', () => { forgeCustomCfg.slot = slotSel.value; renderForgeModal(); });
    customBoxEl.querySelectorAll<HTMLSelectElement>('select[data-custom-opt]').forEach(sel => {
      sel.addEventListener('change', () => {
        const i = Number(sel.getAttribute('data-custom-opt'));
        forgeCustomCfg.opts[i] = sel.value;
        renderForgeModal();
      });
    });
    const craftCustomBtn = document.getElementById('btn-craft-custom-set');
    if (craftCustomBtn) craftCustomBtn.addEventListener('click', () => craftCustomSetItem());
  }

  const recipes = [
    { id: 'buy_ts_5', name: 'Mua 5 Thiên Thạch Cường Hóa', desc: 'Nguyên liệu cường hóa trang bị +1 đến +12 (không vỡ đồ)', cost: 225, color: '#38bdf8' },
    { id: 'blue_eq', name: `Đúc Trang Bị Tinh / Linh Phẩm (Bậc ${Math.max(2, craftTier - 1)})`, desc: 'Ngẫu nhiên 1 món Tinh Phẩm hoặc Linh Phẩm theo bậc hiện tại', cost: 120, color: '#60a5fa' },
    { id: 'purple_eq', name: `Đúc Bảo Giáp Linh Phẩm (Bậc ${craftTier})`, desc: 'Chắc chắn ra 1 món Linh Phẩm (3–4 dòng chỉ số cao)', cost: 280, color: '#c084fc' },
    { id: 'gold_wep', name: `Đúc Thần Binh Tuyệt Phẩm (Bậc ${craftTier})`, desc: 'Rèn vũ khí Tuyệt Phẩm 4 dòng sát thương lớn', cost: 650, color: '#ffd43b' },
    { id: 'hv_set', setId: 'phan_thien', name: `Đúc Bộ Hỏa Vân Chi Diệm (Bậc ${craftTier})`, desc: '1 món Truyền Thế Bộ Hỏa Vân — Công lửa, Chí mạng & Thiêu đốt (2/4/6 món)', cost: 900, color: '#fb923c' },
    { id: 'pa_set', setId: 'thuong_lan', name: `Đúc Bộ Phong Ảnh Lưu Quang (Bậc ${craftTier})`, desc: '1 món Truyền Thế Bộ Phong Ảnh — Tốc đánh, Giảm hồi chiêu & Khiên chắn (2/4/6 món)', cost: 900, color: '#38bdf8' },
    { id: 'sn_set', setId: 'huyen_thiet', name: `Đúc Bộ Sơn Nhạc Bất Hoại (Bậc ${craftTier})`, desc: '1 món Truyền Thế Bộ Sơn Nhạc — Máu, Giáp, Hút máu & Phản đòn (2/4/6 món)', cost: 950, color: '#93c5fd' },
    { id: 'tk_set', setId: 'tang_kiem', name: `Đúc Bộ Kim Lôi Chiến Giáp (Bậc ${Math.max(4, craftTier)})`, desc: '1 món Truyền Thế Bộ Kim Lôi — Công vật lý, ST chí mạng & Kiếm ảnh (2/4/6 món)', cost: 1100, color: '#fb7185' }
  ];
  craftEl.innerHTML = '';
  for (const r of recipes) {
    const row = document.createElement('div');
    row.className = 'npc-row';
    row.innerHTML = `
      <div class="npc-row-info">
        <div class="npc-row-title" style="color:${r.color};">${r.name}</div>
        <div class="npc-row-desc">${r.desc}</div>
      </div>
      <div class="npc-row-actions">
        <button class="mini-btn" type="button">${r.id === 'buy_ts_5' ? 'Mua' : 'Đúc'} (${r.cost}B)</button>
      </div>
    `;
    row.querySelector('button').addEventListener('click', () => craftFromBlacksmith(r));
    craftEl.appendChild(row);
  }

  const eqKeys = VALID_EQUIP_SLOTS.filter(k => h.equipped[k]);

  // TAB 1: Cường Hóa (+1 -> +12)
  refineEl.innerHTML = '';
  if (!eqKeys.length) {
    refineEl.innerHTML = '<div class="npc-row-desc" style="padding:6px;">Nhân vật chưa mặc trang bị nào để cường hóa.</div>';
  } else {
    for (const slotKey of eqKeys) {
      const it = h.equipped[slotKey];
      const rm = RARITY_META[it.rarity] || RARITY_META.white;
      const curLv = it.refine || 0;
      const refTag = curLv > 0 ? ` +${curLv}` : '';
      const cfg = getRefineStepConfig(curLv);
      const rate = clamp(cfg.baseRate + (it.blessPct || 0), 10, 100);
      const blessTxt = (it.blessPct || 0) > 0 ? ` · Chúc phúc +${it.blessPct}%` : '';
      const row = document.createElement('div');
      row.className = 'npc-row';
      row.innerHTML = `
        <div class="npc-row-info">
          <div class="npc-row-title" style="color:${rm.color};">${it.name}${refTag}</div>
          <div class="npc-row-desc">
            ${it.slotLabel} · ${it.baseLabel} +${it.baseValue}
            ${curLv < MAX_REFINE_LV ? `<br/><span style="color:#93c5fd;">Tỉ lệ: ${rate}%${blessTxt}</span>` : ' · <span style="color:#fde047;">★ Tối đa</span>'}
          </div>
        </div>
        <div class="npc-row-actions">
          <button class="mini-btn" type="button" ${curLv >= MAX_REFINE_LV ? 'disabled' : ''}>
            ${curLv >= MAX_REFINE_LV ? 'MAX' : `+${cfg.nextLv} (${cfg.tianShi}Đ · ${cfg.silver}B)`}
          </button>
        </div>
      `;
      row.querySelector('button').addEventListener('click', () => refineEquippedSlot(slotKey));
      refineEl.appendChild(row);
    }
  }

  // TAB 2: Khảm Linh Thạch
  if (gemBarEl && socketEl) {
    if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
    gemBarEl.innerHTML = '';
    for (const g of Object.values(LING_SHI_DEFS)) {
      const qty = h.lingShi[g.id] || 0;
      const chip = document.createElement('div');
      chip.className = 'gem-chip' + (selectedSocketGemId === g.id ? ' selected-gem' : '');
      chip.style.cursor = 'pointer';
      chip.innerHTML = `
        <div>
          <div style="font-weight:700; color:${g.color};">◆ ${g.name}</div>
          <div style="font-size:10px; color:#94a3b8;">${g.desc}</div>
        </div>
        <strong class="tabular" style="color:#fde047;">x${qty}</strong>
      `;
      chip.addEventListener('click', () => {
        selectedSocketGemId = g.id;
        renderForgeModal();
      });
      gemBarEl.appendChild(chip);
    }

    socketEl.innerHTML = '';
    const curGem = LING_SHI_DEFS[selectedSocketGemId] || LING_SHI_DEFS.fire || Object.values(LING_SHI_DEFS)[0];
    for (const slotKey of eqKeys) {
      const it = h.equipped[slotKey];
      const rm = RARITY_META[it.rarity] || RARITY_META.white;
      const gIn = it.socketGem && LING_SHI_DEFS[it.socketGem];
      const row = document.createElement('div');
      row.className = 'npc-row';
      row.innerHTML = `
        <div class="npc-row-info">
          <div class="npc-row-title" style="color:${rm.color};">${it.name}</div>
          <div class="npc-row-desc">${gIn ? `Đang khảm: <strong style="color:${gIn.color};">${gIn.name}</strong> (${gIn.desc})` : 'Chưa khảm Linh Thạch (1 lỗ)'}</div>
        </div>
        <div class="npc-row-actions">
          <button class="mini-btn" type="button" data-act="sock">Khảm ${curGem.name.split(' ')[0]}</button>
          ${gIn ? `<button class="mini-btn" type="button" data-act="unsock">Tháo</button>` : ''}
        </div>
      `;
      row.querySelector('[data-act="sock"]').addEventListener('click', () => socketGemToSlot(slotKey, curGem.id));
      const uBtn = row.querySelector('[data-act="unsock"]');
      if (uBtn) uBtn.addEventListener('click', () => unsocketGemFromSlot(slotKey));
      socketEl.appendChild(row);
    }
  }
}

document.getElementById('close-shop').addEventListener('click', closeNpcWindows);
