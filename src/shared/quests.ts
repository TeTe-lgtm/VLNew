export const STORY_CHAPTERS: any[] = [
  {
    id: 0,
    title: 'Hồi 1: Khởi Đầu Giang Hồ',
    mapId: 'moc_khe',
    lore: 'Lý Trưởng Lão truyền tin: Tàn dư Hắc Phong Trại đang quấy nhiễu vùng ven Mộc Khê Trấn, truy tìm Mảnh Sơn Hà Xã Tắc thất lạc.',
    kindA: 'hedgehog', nameA: 'Thích Đồn Thú', goalA: 5, wx: 21.5, wy: 36.2,
    rewardText: '+300 EXP · +180 Bạc · +3 Thiên Thạch',
    exp: 300, silver: 180, tianShi: 3,
  },
  {
    id: 1,
    title: 'Hồi 2: Lửa Dữ Rừng Sâu',
    mapId: 'moc_khe',
    lore: 'Đàn Thiết Nha Trư đột biến do tà khí tràn ra Đồng Cỏ Hoang. Hãy dẹp yên bầy thú dữ và rèn binh khí đạt ít nhất +3 tại Thợ Rèn.',
    kindA: 'boar', nameA: 'Thiết Nha Trư', goalA: 6, needRefine3: true, wx: 33.6, wy: 27.2,
    rewardText: '+580 EXP · +320 Bạc · +5 Thiên Thạch · 1 Hỏa Long Thạch',
    exp: 580, silver: 320, tianShi: 5, gem: 'fire',
  },
  {
    id: 2,
    title: 'Hồi 3: Đột Kích Hắc Phong Trại',
    mapId: 'moc_khe',
    lore: 'Đạo phỉ Hắc Phong mang theo Mật Thư ghi lại vị trí Xích Diệm Cốc. Hãy tiêu diệt đạo phỉ và thu hồi 3 phong Mật Thư.',
    kindA: 'bandit', nameA: 'Hắc Phong Đạo Phỉ', goalA: 8, needScrolls: 3, wx: 37.8, wy: 9.4,
    rewardText: '+1.050 EXP · +520 Bạc · +6 Thiên Thạch · 1 Trang bị Linh Phẩm',
    exp: 1050, silver: 520, tianShi: 6, equipRarity: 'purple', equipTier: 3,
  },
  {
    id: 3,
    title: 'Hồi 4: Trảm Thủ Lĩnh Hắc Phong',
    mapId: 'moc_khe',
    lore: 'Thủ Lĩnh Hắc Phong đích thân giữ Mảnh Sơn Hà I tại trung tâm trại. Đánh bại hắn để đoạt lại bảo đồ và tiến quân vào Xích Diệm Cốc!',
    kindA: 'boss', nameA: 'Thủ Lĩnh Hắc Phong', goalA: 1, wx: 44, wy: 11,
    rewardText: 'Mảnh Sơn Hà I · +2.000 EXP · +900 Bạc · +8 Thiên Thạch · 1 Phá Giáp Thạch',
    exp: 2000, silver: 900, tianShi: 8, gem: 'pen', fragment: 1,
  },
  {
    id: 4,
    title: 'Hồi 5: Thâm Nhập Xích Diệm Cốc',
    mapId: 'xich_diem',
    lore: 'Theo chỉ dẫn từ Mảnh Sơn Hà I, Xích Diệm Cốc đang bị yêu lang và ma tướng dung nham chiếm giữ. Hãy mở đường máu qua thung lũng lửa!',
    kindA: 'flame_wolf', nameA: 'Xích Hỏa Yêu Lang', goalA: 8,
    kindB: 'molten_guard', nameB: 'Viêm Giáp Ma Tướng', goalB: 6, wx: 28.0, wy: 35.4,
    rewardText: 'Mảnh Sơn Hà II · +3.600 EXP · +1.500 Bạc · +10 Thiên Thạch · 1 Sơn Nhạc Thạch',
    exp: 3600, silver: 1500, tianShi: 10, gem: 'iron', fragment: 2,
  },
  {
    id: 5,
    title: 'Hồi 6: Quyết Chiến Cổ Long Viêm Đế',
    mapId: 'xich_diem',
    lore: 'Cổ Long Viêm Đế tại Hỏa Long Đàn nắm giữ Mảnh Sơn Hà cuối cùng cùng chìa khóa Kim Lôi Sơn Trang. Hãy hạ gục ma tôn để xưng danh Võ Lâm Minh Chủ!',
    kindA: 'boss_flame', nameA: 'Cổ Long Viêm Đế', goalA: 1, wx: 45, wy: 12,
    rewardText: 'Mảnh Sơn Hà III · Danh hiệu Võ Lâm Minh Chủ · +6.800 EXP · +2.600 Bạc · +15 Thiên Thạch · Truyền Thế Kim Lôi',
    exp: 6800, silver: 2600, tianShi: 15, setReward: 'tang_kiem', fragment: 3,
  },
];

export const BOUNTY_STAGES_BY_MAP: Record<string, any[]> = {
  moc_khe: [
    { kind: 'boar', name: 'Thiết Nha Trư', goal: 6, wx: 33.6, wy: 27.2, exp: 260, silver: 110, tianShi: 1, tier: 2, minRarity: 'blue', potKind: 'hp', potQty: 3 },
    { kind: 'hedgehog', name: 'Thích Đồn Thú', goal: 6, wx: 21.5, wy: 36.2, exp: 220, silver: 95, tianShi: 1, tier: 1, minRarity: 'blue', potKind: 'mp', potQty: 3 },
    { kind: 'bandit', name: 'Hắc Phong Đạo Phỉ', goal: 6, wx: 37.8, wy: 9.4, exp: 560, silver: 210, tianShi: 2, tier: 3, minRarity: 'purple', potKind: 'rejuv', potQty: 2 },
    { kind: 'boss', name: 'Thủ Lĩnh Hắc Phong', goal: 1, wx: 44, wy: 11, exp: 1250, silver: 420, tianShi: 3, tier: 4, minRarity: 'gold', potKind: 'pill', potQty: 2 },
  ],
  xich_diem: [
    { kind: 'flame_wolf', name: 'Xích Hỏa Yêu Lang', goal: 8, wx: 21.5, wy: 36.2, exp: 920, silver: 340, tianShi: 2, tier: 4, minRarity: 'purple', potKind: 'hp', potQty: 4 },
    { kind: 'molten_guard', name: 'Viêm Giáp Ma Tướng', goal: 6, wx: 33.6, wy: 27.2, exp: 1380, silver: 480, tianShi: 3, tier: 5, minRarity: 'purple', potKind: 'rejuv', potQty: 3 },
    { kind: 'blood_blade', name: 'Huyết Ảnh Kiếm Khách', goal: 6, wx: 37.8, wy: 9.4, exp: 1850, silver: 640, tianShi: 3, tier: 6, minRarity: 'gold', potKind: 'rejuv', potQty: 3 },
    { kind: 'boss_flame', name: 'Cổ Long Viêm Đế', goal: 1, wx: 45, wy: 12, exp: 3800, silver: 1200, tianShi: 5, tier: 6, minRarity: 'gold', potKind: 'pill', potQty: 3 },
  ],
  tang_kiem: [
    { kind: 'tk_guard', name: 'Kim Lôi Hộ Vệ', goal: 8, wx: 21.5, wy: 35.8, exp: 2600, silver: 780, tianShi: 3, tier: 6, minRarity: 'purple', potKind: 'rejuv', potQty: 4 },
    { kind: 'tk_golem', name: 'Kim Lôi Cơ Quan Nhân', goal: 6, wx: 33.4, wy: 27.0, exp: 3800, silver: 1050, tianShi: 4, tier: 7, minRarity: 'gold', potKind: 'pill', potQty: 2 },
    { kind: 'boss_tk', name: 'Kim Lôi Trang Chủ', goal: 1, wx: 44, wy: 12, exp: 8800, silver: 2400, tianShi: 6, tier: 8, minRarity: 'gold', potKind: 'pill', potQty: 4 },
  ],
  huyet_nguc: [
    { kind: 'abyss_wolf', name: 'U Minh Huyết Lang', goal: 8, wx: 21.5, wy: 36.2, exp: 5400, silver: 1600, tianShi: 5, tier: 8, minRarity: 'purple', potKind: 'rejuv', potQty: 5 },
    { kind: 'abyss_warden', name: 'Huyết Ngục Ma Tướng', goal: 6, wx: 33.6, wy: 27.2, exp: 7800, silver: 2300, tianShi: 6, tier: 8, minRarity: 'gold', potKind: 'pill', potQty: 3 },
    { kind: 'abyss_blade', name: 'Tu La Kiếm Ma', goal: 6, wx: 37.8, wy: 9.4, exp: 10500, silver: 3100, tianShi: 7, tier: 9, minRarity: 'gold', potKind: 'pill', potQty: 4 },
    { kind: 'boss_abyss', name: 'Cửu U Ma Đế', goal: 1, wx: 45, wy: 12, exp: 19500, silver: 5200, tianShi: 10, tier: 9, minRarity: 'gold', potKind: 'pill', potQty: 5 },
  ],
  bang_phong: [
    { kind: 'frost_wolf', name: 'Tuyết Ảnh Yêu Lang', goal: 8, wx: 21.5, wy: 36.0, exp: 12800, silver: 3400, tianShi: 6, tier: 10, minRarity: 'purple', potKind: 'rejuv', potQty: 5 },
    { kind: 'frost_guard', name: 'Hàn Thiết Băng Vệ', goal: 6, wx: 33.5, wy: 27.0, exp: 18500, silver: 4600, tianShi: 7, tier: 10, minRarity: 'gold', potKind: 'pill', potQty: 4 },
    { kind: 'frost_blade', name: 'Băng Hồn Kiếm Sứ', goal: 6, wx: 37.8, wy: 9.4, exp: 25000, silver: 6000, tianShi: 8, tier: 11, minRarity: 'gold', potKind: 'pill', potQty: 4 },
    { kind: 'boss_frost', name: 'Huyền Băng Kiếm Đế', goal: 1, wx: 44, wy: 12, exp: 48000, silver: 9500, tianShi: 12, tier: 11, minRarity: 'gold', potKind: 'pill', potQty: 6 },
  ],
  thien_ma: [
    { kind: 'demon_hound', name: 'Phần Thiên Ma Lang', goal: 8, wx: 21.5, wy: 36.2, exp: 28000, silver: 6800, tianShi: 8, tier: 12, minRarity: 'gold', potKind: 'rejuv', potQty: 6 },
    { kind: 'demon_titan', name: 'Hắc Viêm Ma Tướng', goal: 6, wx: 33.6, wy: 27.2, exp: 42000, silver: 9200, tianShi: 9, tier: 12, minRarity: 'gold', potKind: 'pill', potQty: 5 },
    { kind: 'demon_reaper', name: 'Thiên Ma Huyết Sát', goal: 6, wx: 37.8, wy: 9.4, exp: 58000, silver: 12500, tianShi: 11, tier: 13, minRarity: 'gold', potKind: 'pill', potQty: 5 },
    { kind: 'boss_demon', name: 'Thiên Ma Chí Tôn', goal: 1, wx: 45, wy: 12, exp: 110000, silver: 18000, tianShi: 15, tier: 13, minRarity: 'gold', potKind: 'pill', potQty: 8 },
  ],
};

export function getBountyListForMap(mapId: string): any[] {
  return BOUNTY_STAGES_BY_MAP[mapId] || BOUNTY_STAGES_BY_MAP.moc_khe;
}
