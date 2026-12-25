import { Sound } from '../audio/sound';
import { BAG_CAPACITY } from '../shared/constants';
import { getItemPowerScore, RARITY_META } from '../shared/items';
import {
  addFloatingText,
  getDerivedStats,
  getHeroTitle,
  hooks,
  invalidateStats,
  pushLog,
  shockwaves,
  spawnBurstParticles,
  state,
} from '../engine/runtime';

const STASH_CAPACITY = 24;
const WINE_COST = 120;

interface OriginalSectDef {
  id: string;
  name: string;
  element: string;
  color: string;
  status: 'active' | 'soon';
  weapon: string;
  desc: string;
}

const ORIGINAL_SECTS: OriginalSectDef[] = [
  {
    id: 'hoa_van',
    name: 'Hỏa Vân Môn',
    element: 'Hệ Hỏa',
    color: '#fb923c',
    status: 'active',
    weapon: 'Trường Kiếm · Xích Diệm',
    desc: 'Lấy liệt hỏa làm căn cơ — kiếm khí bùng nổ diện rộng, thiêu đốt kẻ địch và dồn sát thương chí mạng.',
  },
  {
    id: 'kim_cang',
    name: 'Kim Cang Tông',
    element: 'Hệ Kim',
    color: '#facc15',
    status: 'soon',
    weapon: 'Trường Đao · Kim Thân',
    desc: 'Ngoại công cương mãnh, thân pháp bất hoại, hộ giáp dày và khả năng phản chấn sát thương cận chiến.',
  },
  {
    id: 'thanh_phong',
    name: 'Thanh Phong Các',
    element: 'Hệ Mộc',
    color: '#4ade80',
    status: 'soon',
    weapon: 'Ám Khí · Độc Chưởng',
    desc: 'Thân pháp phiêu dật như gió, chuyên xuất độc chưởng và cạm bẫy bào mòn huyết khí kẻ thù.',
  },
  {
    id: 'bang_tam',
    name: 'Băng Tâm Cung',
    element: 'Hệ Thủy',
    color: '#38bdf8',
    status: 'soon',
    weapon: 'Song Kiếm · Hàn Băng',
    desc: 'Băng phong kiếm khí tầm xa, làm chậm bước tiến kẻ địch kết hợp tâm pháp hồi phục sinh lực.',
  },
  {
    id: 'thai_hu',
    name: 'Thái Hư Đạo',
    element: 'Hệ Thổ',
    color: '#c084fc',
    status: 'soon',
    weapon: 'Pháp Kiếm · Lôi Trận',
    desc: 'Dẫn lôi đình lập kiếm trận khống chế diện rộng, hộ thuẫn chân khí bảo vệ đồng đạo trong loạn chiến.',
  },
];

interface ArenaMilestone {
  level: number;
  title: string;
  silver: number;
  tianShi: number;
  gemKey?: 'fire' | 'iron' | 'wind' | 'pen';
  gemCount?: number;
  gemLabel?: string;
}

const ARENA_MILESTONES: ArenaMilestone[] = [
  { level: 1, title: 'Nhập Môn Giang Hồ', silver: 200, tianShi: 3 },
  { level: 5, title: 'Sơ Lộ Phong Mang', silver: 400, tianShi: 5, gemKey: 'fire', gemCount: 1, gemLabel: '1 Hỏa Long Thạch' },
  { level: 10, title: 'Tiểu Hữu Danh Khí', silver: 800, tianShi: 8, gemKey: 'iron', gemCount: 1, gemLabel: '1 Huyền Thiết Thạch' },
  { level: 20, title: 'Danh Chấn Nhất Phương', silver: 1500, tianShi: 12, gemKey: 'wind', gemCount: 1, gemLabel: '1 Thanh Phong Thạch' },
  { level: 30, title: 'Nhất Đại Tông Sư', silver: 3000, tianShi: 18, gemKey: 'pen', gemCount: 1, gemLabel: '1 Phá Giáp Thạch' },
  { level: 45, title: 'Võ Lâm Chí Tôn', silver: 5000, tianShi: 25, gemKey: 'fire', gemCount: 2, gemLabel: '2 Hỏa Long Thạch' },
  { level: 60, title: 'Thiên Hạ Đệ Nhất', silver: 10000, tianShi: 40, gemKey: 'pen', gemCount: 2, gemLabel: '2 Phá Giáp Thạch' },
];

export type CityNpcKind = 'warehouse' | 'innkeeper' | 'sect_master' | 'arena_master';

let activeCityNpcKind: CityNpcKind | null = null;

function ensureCityHeroFields(): void {
  const h = state.hero;
  if (!Array.isArray(h.stash)) h.stash = [];
  if (!Array.isArray(h.claimedAchievements)) h.claimedAchievements = [];
  if (typeof h.sectGiftClaimed !== 'boolean') h.sectGiftClaimed = false;
  if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
}

function getHeroCombatPower(): number {
  const stats = getDerivedStats();
  const eq = state.hero.equipped || {};
  let eqScore = 0;
  for (const key of Object.keys(eq)) {
    if (eq[key]) eqScore += getItemPowerScore(eq[key]);
  }
  return Math.round(
    stats.atk * 4.5 +
      stats.fireAtk * 4.2 +
      stats.def * 3.4 +
      stats.maxHp * 0.48 +
      stats.critPct * 16 +
      eqScore * 0.35
  );
}

function getTotalRefineLevel(): number {
  const eq = state.hero.equipped || {};
  let total = 0;
  for (const key of Object.keys(eq)) {
    if (eq[key]) total += Number(eq[key].refine || 0);
  }
  return total;
}

function renderWarehouseBody(bodyEl: HTMLElement): void {
  ensureCityHeroFields();
  const h = state.hero;
  const stashItems: any[] = h.stash;
  const bagItems: any[] = h.bag || [];

  const renderRow = (it: any, idx: number, source: 'stash' | 'bag') => {
    const rm = RARITY_META[it.rarity] || RARITY_META.white;
    const refTag = (it.refine || 0) > 0 ? ` +${it.refine}` : '';
    const lockTag = it.locked ? ' 🔒' : '';
    const score = Math.round(getItemPowerScore(it));
    const btnLabel = source === 'stash' ? 'Lấy ra Túi' : 'Cất vào Kho';
    return `
      <div class="city-item-row" style="border-left: 3px solid ${rm.color};">
        <div class="city-item-info">
          <div class="city-item-name" style="color:${rm.color};">${it.name}${refTag}${lockTag}</div>
          <div class="city-item-meta">${it.slotLabel || it.slot} · ${rm.name} · Lực Chiến ${score}</div>
        </div>
        <button type="button" class="mini-btn" data-act="${source}" data-idx="${idx}">${btnLabel}</button>
      </div>
    `;
  };

  bodyEl.innerHTML = `
    <div class="npc-subbar">
      <span>“Rương Thiên Đô niêm phong bảo vật — chống bán nhầm khi luyện công.”</span>
      <strong class="tabular" style="color:#fbbf24;">Kho: ${stashItems.length}/${STASH_CAPACITY}</strong>
    </div>
    <div class="city-split-grid">
      <div class="city-col">
        <div class="city-col-head">
          <span>Rương Chứa Đồ</span>
          <span class="tabular" style="color:#fbbf24;">${stashItems.length}/${STASH_CAPACITY} ô</span>
        </div>
        <div class="city-scroll-list">
          ${
            stashItems.length
              ? stashItems.map((it, idx) => renderRow(it, idx, 'stash')).join('')
              : '<div class="city-empty">Rương đang trống. Hãy chọn trang bị bên Hành Trang để cất giữ.</div>'
          }
        </div>
      </div>
      <div class="city-col">
        <div class="city-col-head">
          <span>Hành Trang Hiện Có</span>
          <span class="tabular" style="color:#93c5fd;">${bagItems.length}/${BAG_CAPACITY} ô</span>
        </div>
        <div class="city-scroll-list">
          ${
            bagItems.length
              ? bagItems.map((it, idx) => renderRow(it, idx, 'bag')).join('')
              : '<div class="city-empty">Hành Trang chưa có trang bị dự phòng nào.</div>'
          }
        </div>
      </div>
    </div>
  `;

  bodyEl.querySelectorAll<HTMLButtonElement>('button[data-act="bag"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-idx'));
      if (h.stash.length >= STASH_CAPACITY) {
        pushLog(`Rương Thiên Đô đã đầy (${STASH_CAPACITY}/${STASH_CAPACITY} ô)!`, 'warn');
        return;
      }
      const item = h.bag[idx];
      if (!item) return;
      h.bag.splice(idx, 1);
      h.stash.push(item);
      state.selectedBagIndex = null;
      Sound.equip();
      pushLog(`Đã cất [${item.name}] vào Rương Thiên Đô.`, 'gold');
      hooks.renderInventory();
      hooks.updateHUD();
      hooks.saveGame();
      renderWarehouseBody(bodyEl);
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>('button[data-act="stash"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-idx'));
      if (h.bag.length >= BAG_CAPACITY) {
        pushLog(`Hành Trang đã đầy (${BAG_CAPACITY}/${BAG_CAPACITY} ô), hãy dọn túi trước!`, 'warn');
        return;
      }
      const item = h.stash[idx];
      if (!item) return;
      h.stash.splice(idx, 1);
      h.bag.push(item);
      Sound.equip();
      pushLog(`Đã lấy [${item.name}] từ Rương về Hành Trang.`, 'gold');
      hooks.renderInventory();
      hooks.updateHUD();
      hooks.saveGame();
      renderWarehouseBody(bodyEl);
    });
  });
}

function renderInnkeeperBody(bodyEl: HTMLElement): void {
  const h = state.hero;
  const stats = getDerivedStats();
  const wineLeft = Math.ceil(h.buffs?.pill || 0);
  const canAfford = h.silver >= WINE_COST;

  bodyEl.innerHTML = `
    <div class="npc-subbar">
      <span>“Mời thiếu hiệp dừng chân Tửu Lâu Thiên Đô uống chén rượu ấm!”</span>
      <strong class="tabular" style="color:#f5cd6a;">${h.silver} Bạc</strong>
    </div>
    <div class="city-card-stack">
      <div class="npc-row">
        <div class="npc-row-info">
          <div class="npc-row-title" style="color:#4ade80;">✦ Nghỉ Ngơi Hồi Phục (Miễn Phí)</div>
          <div class="npc-row-desc">Hồi đầy ngay 100% Huyết Khí (${Math.round(h.hp)}/${Math.round(stats.maxHp)}) và Nội Công (${Math.round(h.mp)}/${Math.round(stats.maxMp)}).</div>
        </div>
        <div class="npc-row-actions">
          <button id="btn-inn-rest" class="mini-btn" type="button" style="border-color:#4ade80; color:#86efac;">Nghỉ Ngơi</button>
        </div>
      </div>

      <div class="npc-row">
        <div class="npc-row-info">
          <div class="npc-row-title" style="color:#fb7185;">🍶 Uống Hào Khí Tửu (${WINE_COST} Bạc)</div>
          <div class="npc-row-desc">
            Kích hoạt <strong>180 giây</strong> tăng <strong>+18% Võ Lực · +18% Diễm Sát · +18% Hộ Giáp</strong> + hồi đầy 100% HP/MP.
            ${wineLeft > 0 ? `<br/><span style="color:#fde047;">Đang có hiệu lực: còn ${wineLeft}s</span>` : ''}
          </div>
        </div>
        <div class="npc-row-actions">
          <button id="btn-inn-wine" class="mini-btn" type="button" ${canAfford ? '' : 'disabled'}>Uống (${WINE_COST}B)</button>
        </div>
      </div>

      <div class="city-tip-box">
        <div class="city-tip-title">📜 Tin Đồn Giang Hồ · Lộ Trình Săn Boss</div>
        <ul class="city-tip-list">
          <li><strong>Cấp 1–12:</strong> Mộc Khê Trấn — săn <em>Hắc Phong Đại Đạo</em> lấy trang bị khởi đầu.</li>
          <li><strong>Cấp 12–28:</strong> Xích Diệm Cốc — diệt <em>Viêm Ma Hoàng</em>, gom Thiên Thạch cường hóa +7.</li>
          <li><strong>Cấp 28–55:</strong> Kim Lôi Sơn Trang → Huyết Ngục → Băng Phong → Thiên Ma Địa Cung.</li>
        </ul>
        <button id="btn-inn-map" class="mini-btn" type="button" style="margin-top:6px;">▸ Mở Bản Đồ Xa Phu (M)</button>
      </div>
    </div>
  `;

  bodyEl.querySelector('#btn-inn-rest')?.addEventListener('click', () => {
    const st = getDerivedStats();
    h.hp = st.maxHp;
    h.mp = st.maxMp;
    Sound.heal();
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.25, maxRadius: 2.0, color: '#4ade80', life: 0.5, maxLife: 0.5 });
    spawnBurstParticles(h.wx, h.wy, 18, '#4ade80', 18, 65);
    addFloatingText(h.wx, h.wy, 'Hồi đầy Huyết & Nội!', '#4ade80', 1.15);
    pushLog('Đã nghỉ ngơi tại Tửu Lâu Thiên Đô — hồi phục 100% Huyết Khí & Nội Công!', 'heal');
    hooks.updateHUD();
    hooks.saveGame();
    renderInnkeeperBody(bodyEl);
  });

  bodyEl.querySelector('#btn-inn-wine')?.addEventListener('click', () => {
    if (h.silver < WINE_COST) {
      pushLog(`Cần ${WINE_COST} Bạc để gọi bình Hào Khí Tửu!`, 'warn');
      return;
    }
    h.silver -= WINE_COST;
    if (!h.buffs) h.buffs = { f: 0, g: 0, pill: 0 };
    h.buffs.pill = Math.max(h.buffs.pill || 0, 180);
    invalidateStats();
    const st = getDerivedStats();
    h.hp = st.maxHp;
    h.mp = st.maxMp;
    Sound.buff();
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.3, maxRadius: 2.4, color: '#fb7185', life: 0.55, maxLife: 0.55 });
    spawnBurstParticles(h.wx, h.wy, 24, '#fbbf24', 20, 80);
    addFloatingText(h.wx, h.wy, 'Hào Khí Tửu +18% (180s)!', '#fde047', 1.2);
    pushLog('Uống cạn Hào Khí Tửu — tăng +18% Võ Lực, Diễm Sát, Hộ Giáp trong 180 giây!', 'gold');
    hooks.updateHUD();
    hooks.saveGame();
    renderInnkeeperBody(bodyEl);
  });

  bodyEl.querySelector('#btn-inn-map')?.addEventListener('click', () => {
    hooks.openWorldMapModal();
  });
}

function renderSectMasterBody(bodyEl: HTMLElement): void {
  ensureCityHeroFields();
  const h = state.hero;
  const claimed = !!h.sectGiftClaimed;

  bodyEl.innerHTML = `
    <div class="npc-subbar">
      <span>“Ngũ Đại Tông Môn tương sinh tương khắc — Kim · Mộc · Thủy · Hỏa · Thổ.”</span>
      <strong style="color:#fb923c;">Môn Phái: Hỏa Vân Môn</strong>
    </div>
    <div class="npc-row" style="margin-bottom:8px; border-color: rgba(250, 204, 21, 0.45);">
      <div class="npc-row-info">
        <div class="npc-row-title" style="color:#fde047;">🎁 Phúc Lợi Đệ Tử Tông Môn (1 lần)</div>
        <div class="npc-row-desc">Thưởng: <strong>+500 Bạc · +6 Thiên Thạch · +5 Huyết Đan · +5 Linh Đan</strong></div>
      </div>
      <div class="npc-row-actions">
        <button id="btn-sect-gift" class="mini-btn" type="button" ${claimed ? 'disabled' : ''} style="${claimed ? '' : 'border-color:#facc15; color:#fde047;'}">
          ${claimed ? '✓ Đã Nhận' : 'Nhận Quà'}
        </button>
      </div>
    </div>
    <div class="city-sect-grid">
      ${ORIGINAL_SECTS.map(
        (s) => `
        <div class="city-sect-card ${s.status === 'active' ? 'active' : ''}">
          <div class="city-sect-head">
            <span class="city-sect-name" style="color:${s.color};">${s.name}</span>
            <span class="city-sect-tag" style="border-color:${s.color}; color:${s.color};">${s.element}</span>
          </div>
          <div class="city-sect-weapon">${s.weapon}</div>
          <div class="city-sect-desc">${s.desc}</div>
          <div class="city-sect-status ${s.status === 'active' ? 'on' : ''}">
            ${s.status === 'active' ? '★ Đang Tu Luyện' : '⏳ Sắp Khai Mở Chuyển Phái'}
          </div>
        </div>
      `
      ).join('')}
    </div>
  `;

  bodyEl.querySelector('#btn-sect-gift')?.addEventListener('click', () => {
    if (h.sectGiftClaimed) return;
    h.sectGiftClaimed = true;
    h.silver += 500;
    h.tianShi = (h.tianShi || 0) + 6;
    h.hpPotions = (h.hpPotions || 0) + 5;
    h.mpPotions = (h.mpPotions || 0) + 5;
    Sound.levelUp();
    spawnBurstParticles(h.wx, h.wy, 26, '#fde047', 24, 90);
    addFloatingText(h.wx, h.wy, '+500B · +6 Thiên Thạch!', '#fde047', 1.2);
    pushLog('★ Nhận Phúc Lợi Tông Môn: +500 Bạc, +6 Thiên Thạch, +5 Huyết Đan, +5 Linh Đan!', 'hoangkim');
    hooks.updateHUD();
    hooks.renderInventory();
    hooks.saveGame();
    renderSectMasterBody(bodyEl);
  });
}

function renderArenaMasterBody(bodyEl: HTMLElement): void {
  ensureCityHeroFields();
  const h = state.hero;
  const power = getHeroCombatPower();
  const totalRefine = getTotalRefineLevel();
  const claimedSet = new Set<number>(h.claimedAchievements);

  bodyEl.innerHTML = `
    <div class="city-arena-hero">
      <div class="city-arena-stat">
        <span>Danh Hiệu</span>
        <strong style="color:#fde047;">${getHeroTitle()}</strong>
      </div>
      <div class="city-arena-stat">
        <span>Chiến Lực</span>
        <strong class="tabular" style="color:#fb7185;">${power.toLocaleString('vi-VN')}</strong>
      </div>
      <div class="city-arena-stat">
        <span>Cấp / Quái Hạ</span>
        <strong class="tabular" style="color:#86efac;">Lv.${h.level} · ${h.kills || 0}</strong>
      </div>
      <div class="city-arena-stat">
        <span>Tổng Cường Hóa</span>
        <strong class="tabular" style="color:#38bdf8;">+${totalRefine}</strong>
      </div>
    </div>
    <div class="city-col-head" style="margin:8px 0 6px;">
      <span>⚔ Thành Tựu Cảnh Giới Lôi Đài</span>
      <span style="color:#94a3b8; font-size:10.5px;">Lôi Đài PvP liên server mở ở Giai Đoạn 2</span>
    </div>
    <div class="city-scroll-list" style="max-height:42vh;">
      ${ARENA_MILESTONES.map((m) => {
        const isClaimed = claimedSet.has(m.level);
        const canClaim = !isClaimed && h.level >= m.level;
        const rewardStr = `+${m.silver.toLocaleString('vi-VN')} Bạc · +${m.tianShi} Thiên Thạch${m.gemLabel ? ` · +${m.gemLabel}` : ''}`;
        return `
          <div class="npc-row" style="${canClaim ? 'border-color: rgba(74, 222, 128, 0.65);' : ''}">
            <div class="npc-row-info">
              <div class="npc-row-title" style="color:${isClaimed ? '#86efac' : canClaim ? '#fde047' : '#e2e8f0'};">
                [Cấp ${m.level}] ${m.title}
              </div>
              <div class="npc-row-desc">Thưởng: ${rewardStr}</div>
            </div>
            <div class="npc-row-actions">
              <button type="button" class="mini-btn" data-ach-lv="${m.level}" ${canClaim ? '' : 'disabled'} style="${canClaim ? 'border-color:#4ade80; color:#86efac;' : ''}">
                ${isClaimed ? '✓ Đã Nhận' : canClaim ? '★ Nhận' : `Cần Lv.${m.level}`}
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  bodyEl.querySelectorAll<HTMLButtonElement>('button[data-ach-lv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lv = Number(btn.getAttribute('data-ach-lv'));
      const m = ARENA_MILESTONES.find((x) => x.level === lv);
      if (!m || h.level < m.level || h.claimedAchievements.includes(m.level)) return;
      h.claimedAchievements.push(m.level);
      h.silver += m.silver;
      h.tianShi = (h.tianShi || 0) + m.tianShi;
      if (m.gemKey && m.gemCount) {
        h.lingShi[m.gemKey] = (h.lingShi[m.gemKey] || 0) + m.gemCount;
      }
      Sound.levelUp();
      shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.3, maxRadius: 2.5, color: '#facc15', life: 0.55, maxLife: 0.55 });
      spawnBurstParticles(h.wx, h.wy, 28, '#fde047', 24, 95);
      addFloatingText(h.wx, h.wy, `Thành Tựu Lv.${m.level}!`, '#fde047', 1.2);
      pushLog(
        `★ Lĩnh thưởng Lôi Đài [${m.title}]: +${m.silver} Bạc, +${m.tianShi} Thiên Thạch${m.gemLabel ? `, +${m.gemLabel}` : ''}!`,
        'hoangkim'
      );
      hooks.updateHUD();
      hooks.renderInventory();
      hooks.saveGame();
      renderArenaMasterBody(bodyEl);
    });
  });
}

const CITY_NPC_TITLES: Record<CityNpcKind, string> = {
  warehouse: 'Thủ Khố Thiên Đô · Rương Chứa Đồ (24 Ô)',
  innkeeper: 'Chưởng Quầy Tửu Lâu · Hồi Phục & Hào Khí Tửu',
  sect_master: 'Chưởng Môn Sứ Giả · Ngũ Đại Tông Môn',
  arena_master: 'Tổng Quản Lôi Đài · Bảng Chiến Lực & Thành Tựu',
};

export function renderCityNpcModal(): void {
  if (!activeCityNpcKind) return;
  const titleEl = document.getElementById('city-npc-title');
  const bodyEl = document.getElementById('city-npc-body');
  if (!titleEl || !bodyEl) return;
  titleEl.textContent = CITY_NPC_TITLES[activeCityNpcKind];
  if (activeCityNpcKind === 'warehouse') renderWarehouseBody(bodyEl);
  else if (activeCityNpcKind === 'innkeeper') renderInnkeeperBody(bodyEl);
  else if (activeCityNpcKind === 'sect_master') renderSectMasterBody(bodyEl);
  else if (activeCityNpcKind === 'arena_master') renderArenaMasterBody(bodyEl);
}

export function openCityNpcModal(kind: CityNpcKind): void {
  activeCityNpcKind = kind;
  renderCityNpcModal();
  const winEl = document.getElementById('win-city-npc');
  if (winEl) winEl.classList.add('open');
}
