import { CAMP_ZONE_RADIUS, SAFE_ZONE_RADIUS } from './constants';
import { distToSeg, IsoPoint } from './isoMath';

export interface WorldMapDef {
  id: string;
  name: string;
  shortName: string;
  recLevel: string;
  minRecLv: number;
  isCity?: boolean;
  safeName: string;
  midName: string;
  bossName: string;
  townCenter: IsoPoint;
  campCenter: IsoPoint;
  baseBg: string;
  thumb: string;
  desc: string;
  monstersText: string;
  dropsText: string;
  travelCost?: number;
}

export const WORLD_MAPS: Record<string, WorldMapDef> = {
  thien_do: {
    id: 'thien_do',
    name: 'Thiên Đô Thành (Thành Thị An Toàn)',
    shortName: 'Thiên Đô Thành',
    recLevel: 'Khu An Toàn',
    minRecLv: 1,
    isCity: true,
    safeName: 'Quảng Trường Thiên Đô',
    midName: 'Đại Lộ Hoàng Thành',
    bossName: 'Lôi Đài Tỷ Võ',
    townCenter: { wx: 30, wy: 30 },
    campCenter: { wx: 30, wy: 30 },
    baseBg: '#38322a',
    thumb: '/assets/tiles/town.webp',
    desc: 'Kinh đô võ lâm an toàn tuyệt đối — quy tụ Hoàng Thành Đại Điện, Lôi Đài Tỷ Võ, Tửu Lâu, Thủ Khố và đủ 8 NPC dịch vụ.',
    monstersText: 'Khu An Toàn 100% · 0 Quái · 8 NPC Thành Thị · Tự do cất đồ & nghỉ ngơi',
    dropsText: 'Rương Đồ 24 Ô · Phúc Lợi Tông Môn · Thưởng Cảnh Giới · Rượu Anh Hùng',
  },
  moc_khe: {
    id: 'moc_khe',
    name: 'Mộc Khê Trấn & Hắc Phong Trại',
    shortName: 'Mộc Khê Trấn',
    recLevel: 'Cấp 1 – 9',
    minRecLv: 1,
    safeName: 'Mộc Khê Trấn',
    midName: 'Đồng Cỏ Hoang',
    bossName: 'Hắc Phong Trại',
    townCenter: { wx: 20, wy: 49 },
    campCenter: { wx: 44, wy: 11 },
    baseBg: '#2d4426',
    thumb: '/assets/tiles/grass.webp',
    desc: 'Trấn nhỏ ven rừng yên bình, bãi luyện tân thủ và sào huyệt Hắc Phong Đạo Phỉ.',
    monstersText: 'Thích Đồn Thú (1) · Thiết Nha Trư (3) · Đạo Phỉ (6) · Boss Thủ Lĩnh (8)',
    dropsText: 'Trang bị Bậc 1–3 · Thiên Thạch · Mật Thư Hắc Phong · Mảnh Sơn Hà I',
  },
  xich_diem: {
    id: 'xich_diem',
    name: 'Xích Diệm Cốc (Bãi Train Mới)',
    shortName: 'Xích Diệm Cốc',
    recLevel: 'Cấp 8 – 18',
    minRecLv: 8,
    safeName: 'Doanh Trại Xích Diệm',
    midName: 'Thung Lũng Dung Nham',
    bossName: 'Hỏa Long Đàn',
    townCenter: { wx: 18, wy: 48 },
    campCenter: { wx: 45, wy: 12 },
    baseBg: '#261b18',
    thumb: '/assets/tiles/volcanic.webp',
    desc: 'Hẻm núi dung nham rực lửa — bãi luyện công trung cao cấp, rớt nhiều Thiên Thạch & Linh Thạch.',
    monstersText: 'Xích Hỏa Yêu Lang (10) · Viêm Giáp Ma Tướng (13) · Huyết Ảnh Kiếm Khách (15) · Boss Cổ Long Viêm Đế (18)',
    dropsText: 'Trang bị Bậc 4–6 · Thiên Thạch x2 · Linh Thạch Khảm · Bộ Kim Lôi',
  },
  tang_kiem: {
    id: 'tang_kiem',
    name: 'Kim Lôi Sơn Trang (Bí Cảnh)',
    shortName: 'Kim Lôi Sơn Trang',
    recLevel: 'Cấp 15 – 25',
    minRecLv: 15,
    safeName: 'Tiền Sảnh Kim Lôi',
    midName: 'Lôi Các Lá Đỏ',
    bossName: 'Lôi Trì Trung Tâm',
    townCenter: { wx: 19, wy: 48 },
    campCenter: { wx: 44, wy: 12 },
    baseBg: '#2d2b24',
    thumb: '/assets/tiles/tangkiem.webp',
    desc: 'Bí cảnh Kim Lôi Sơn Trang, nơi quy tụ Cơ Quan Nhân và Kim Lôi Trang Chủ.',
    monstersText: 'Kim Lôi Hộ Vệ (16) · Kim Lôi Cơ Quan Nhân (19) · Boss Kim Lôi Trang Chủ (22)',
    dropsText: 'Trang bị Bậc 6–8 · Chắc chắn Truyền Thế Kim Lôi · Linh Thạch Cao Cấp',
  },
  huyet_nguc: {
    id: 'huyet_nguc',
    name: 'Huyết Ngục Thâm Uyên (Siêu Cấp)',
    shortName: 'Huyết Ngục',
    recLevel: 'Cấp 25 – 35',
    minRecLv: 25,
    safeName: 'Trạm Gác Trấn Ma',
    midName: 'U Minh Huyết Cốc',
    bossName: 'Cửu U Ma Đàn',
    townCenter: { wx: 18, wy: 48 },
    campCenter: { wx: 45, wy: 12 },
    baseBg: '#1b111c',
    thumb: '/assets/tiles/volcanic.webp',
    desc: 'Cấm địa cấp cao với quái Tinh Anh cực trâu và Đại Boss Cửu U Ma Đế — rớt trang bị Bậc 8–9.',
    monstersText: 'U Minh Huyết Lang (25) · [Tinh Anh] Huyết Ngục Ma Tướng (28) · [Tinh Anh] Tu La Kiếm Ma (31) · Boss Cửu U Ma Đế (35)',
    dropsText: 'Trang bị Bậc 8–9 · Truyền Thế Tứ Bộ · Thiên Thạch x5 · Linh Thạch Chắc Chắn',
  },
  bang_phong: {
    id: 'bang_phong',
    name: 'Hàn Băng Tuyết Lĩnh (Tuyệt Địa)',
    shortName: 'Hàn Băng Lĩnh',
    recLevel: 'Cấp 36 – 46',
    minRecLv: 36,
    safeName: 'Đồn Trấn Tuyết',
    midName: 'Băng Phong Cổ Đạo',
    bossName: 'Huyền Băng Kiếm Đàn',
    townCenter: { wx: 19, wy: 48 },
    campCenter: { wx: 44, wy: 12 },
    baseBg: '#101e2b',
    thumb: '/assets/tiles/tangkiem.webp',
    desc: 'Đỉnh tuyết băng giá đầy kiếm hồn cổ đại, quái đánh cực đau và Boss Huyền Băng Kiếm Đế.',
    monstersText: 'Tuyết Ảnh Yêu Lang (36) · [Tinh Anh] Hàn Thiết Băng Vệ (39) · [Tinh Anh] Băng Hồn Kiếm Sứ (42) · Boss Huyền Băng Kiếm Đế (46)',
    dropsText: 'Trang bị Bậc 10–11 · Truyền Thế Tứ Bộ · Thiên Thạch x6 · Linh Thạch Chắc Chắn',
  },
  thien_ma: {
    id: 'thien_ma',
    name: 'Thiên Ma Cấm Đỉnh (Tối Thượng)',
    shortName: 'Thiên Ma Đỉnh',
    recLevel: 'Cấp 48 – 60',
    minRecLv: 48,
    safeName: 'Cổng Phong Ma',
    midName: 'Huyết Viêm Ma Vực',
    bossName: 'Thiên Ma Thần Đàn',
    townCenter: { wx: 18, wy: 48 },
    campCenter: { wx: 45, wy: 12 },
    baseBg: '#240c0c',
    thumb: '/assets/tiles/volcanic.webp',
    desc: 'Cấm địa khó nhất giang hồ với Ma Tướng Tinh Anh siêu trâu và Đại Boss Thiên Ma Chí Tôn (Cấp 60).',
    monstersText: 'Phần Thiên Ma Lang (48) · [Tinh Anh] Hắc Viêm Ma Tướng (52) · [Tinh Anh] Thiên Ma Huyết Sát (56) · Boss Thiên Ma Chí Tôn (60)',
    dropsText: 'Trang bị Bậc 12–13 · Truyền Thế Tứ Bộ · Thiên Thạch x8 · Linh Thạch Chắc Chắn',
  },
};

export function getMapDef(mapId: string): WorldMapDef {
  return WORLD_MAPS[mapId] || WORLD_MAPS.moc_khe;
}

export function getExpNext(lv: number): number {
  return Math.round(120 * Math.pow(1.24, Math.max(0, lv - 1)) + Math.max(0, lv - 1) * 85);
}

export function isPointInSafeZone(mapId: string, wx: number, wy: number): boolean {
  const md = getMapDef(mapId);
  if (md.isCity) return true;
  const tc = md.townCenter;
  return Math.hypot(wx - tc.wx, wy - tc.wy) <= SAFE_ZONE_RADIUS;
}

export function isPointInCampZone(mapId: string, wx: number, wy: number): boolean {
  const md = getMapDef(mapId);
  if (md.isCity) return false;
  const cc = md.campCenter;
  return Math.hypot(wx - cc.wx, wy - cc.wy) <= CAMP_ZONE_RADIUS;
}

export function getRegionInfoForMap(mapId: string, wx: number, wy: number) {
  const md = getMapDef(mapId);
  if (md.isCity) {
    if (wy < 24) return { name: 'Hoàng Thành Đại Điện', color: '#fde047', safe: true };
    if (wx > 39) return { name: 'Lôi Đài Tỷ Võ', color: '#fb923c', safe: true };
    if (wx < 24) return { name: 'Tửu Lâu & Phố Chợ', color: '#6ee7b7', safe: true };
    return { name: md.safeName, color: '#86efac', safe: true };
  }
  if (isPointInSafeZone(mapId, wx, wy)) return { name: md.safeName, color: '#86efac', safe: true };
  if (isPointInCampZone(mapId, wx, wy)) return { name: md.bossName, color: '#fca5a5', safe: false };
  return { name: md.midName, color: '#fde68a', safe: false };
}

export function isDirtPathForMap(mapId: string, x: number, y: number): boolean {
  const md = getMapDef(mapId);
  const tc = md.townCenter;
  const cc = md.campCenter;
  const dMain1 = distToSeg(x, y, tc.wx, tc.wy, 26, 38) + Math.sin(y * 0.45) * 0.45;
  const dMain2 = distToSeg(x, y, 26, 38, 30, 30) + Math.cos(x * 0.42) * 0.42;
  const dMain3 = distToSeg(x, y, 30, 30, 37, 20) + Math.sin(x * 0.4) * 0.42;
  const dMain4 = distToSeg(x, y, 37, 20, cc.wx, cc.wy);
  const dBranchW = distToSeg(x, y, 30, 30, 15, 29);
  const dBranchE = distToSeg(x, y, 30, 30, 42, 37);
  const dCrossPlaza = Math.hypot(x - 30, y - 30) < 2.5;
  return (
    dMain1 < 1.55 ||
    dMain2 < 1.55 ||
    dMain3 < 1.55 ||
    dMain4 < 1.65 ||
    dBranchW < 1.15 ||
    dBranchE < 1.15 ||
    dCrossPlaza
  );
}
