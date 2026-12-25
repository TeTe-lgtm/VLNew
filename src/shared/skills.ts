export interface SkillDef {
  key: string;
  name: string;
  category: 'spam' | 'cooldown' | 'buff';
  mpCost: number;
  cd: number;
  duration: number;
  range: number;
  dmgMult: number;
  maxLv: number;
  svg: string;
}

export const SKILLS: Record<string, SkillDef> = {
  q: {
    key: 'q',
    name: 'Xích Tinh Phá',
    category: 'spam',
    mpCost: 6,
    cd: 0.0,
    duration: 0,
    range: 5.0,
    dmgMult: 1.0,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="13" r="6.5" fill="#ea580c" stroke="#fde047" stroke-width="1.4"/><path d="M12 4c2.2 3 4.5 5.2 4.5 8.5a4.5 4.5 0 0 1-9 0C7.5 9.2 9.8 7 12 4z" fill="#fef08a"/></svg>',
  },
  w: {
    key: 'w',
    name: 'Phần Long Trảm',
    category: 'cooldown',
    mpCost: 18,
    cd: 2.3,
    duration: 0,
    range: 5.5,
    dmgMult: 1.65,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 17c2-5 5-4 7-8 1.5-3 5-5 8-3-1.5 2-1.5 4-3.5 5.5-2.5 1.8-2 4.5-5.5 6-2 0.8-4 1-6-.5z" fill="#f97316" stroke="#fde047" stroke-width="1.3"/><circle cx="16.5" cy="7.5" r="1.4" fill="#fff"/></svg>',
  },
  e: {
    key: 'e',
    name: 'Liên Diễm Bộc',
    category: 'cooldown',
    mpCost: 24,
    cd: 4.8,
    duration: 0,
    range: 2.7,
    dmgMult: 1.45,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="#f97316" stroke-width="2" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="4.2" fill="#dc2626" stroke="#fde047" stroke-width="1.3"/></svg>',
  },
  r: {
    key: 'r',
    name: 'Hỏa Vân Giáng Thế',
    category: 'cooldown',
    mpCost: 38,
    cd: 11.0,
    duration: 0,
    range: 5.8,
    dmgMult: 2.35,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 2l3 7 6-1-4.5 5 2 7-6.5-3.5L5.5 20l2-7L3 8l6 1z" fill="#dc2626" stroke="#fde047" stroke-width="1.2"/><circle cx="12" cy="12" r="2.8" fill="#fff7ed"/></svg>',
  },
  f: {
    key: 'f',
    name: 'Hỏa Mạch Phần Tâm',
    category: 'buff',
    mpCost: 22,
    cd: 22.0,
    duration: 15.0,
    range: 0,
    dmgMult: 0,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 3c3.5 3.6 6 6.8 6 10.2a6 6 0 1 1-12 0C6 9.8 8.5 6.6 12 3z" fill="#b91c1c" stroke="#fbbf24" stroke-width="1.4"/><path d="M12 8.5v7M9 12h6" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round"/></svg>',
  },
  g: {
    key: 'g',
    name: 'Xích Diệm Hộ Thể',
    category: 'buff',
    mpCost: 26,
    cd: 24.0,
    duration: 12.0,
    range: 0,
    dmgMult: 0,
    maxLv: 5,
    svg: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 3l7 3v5.5c0 4.6-3 8.1-7 9.5-4-1.4-7-4.9-7-9.5V6l7-3z" fill="#1e3a5f" stroke="#38bdf8" stroke-width="1.5"/><path d="M12 7.5l2.8 4.5-2.8 4.2-2.8-4.2z" fill="#fde047"/></svg>',
  },
};

export const SKILL_TREE_NODES = [
  { key: 'q', x: 112, y: 46, branch: 'Chiêu đánh chính · Khởi thức', styleCls: '' },
  { key: 'w', x: 112, y: 126, branch: 'Nhánh Hỏa Kiếm · Công kích', styleCls: '' },
  { key: 'e', x: 112, y: 204, branch: 'Nhánh Hỏa Kiếm · Diện rộng', styleCls: '' },
  { key: 'f', x: 248, y: 126, branch: 'Nhánh Tâm Pháp · Cường hóa', styleCls: 'sk-node-buff' },
  { key: 'g', x: 248, y: 204, branch: 'Nhánh Tâm Pháp · Hộ thể', styleCls: 'sk-node-shield' },
  { key: 'r', x: 180, y: 274, branch: 'Tuyệt Học Tối Thượng', styleCls: 'sk-node-ult' },
];

export function getSkillEffectiveMultForLevel(skillKey: string, lv: number): number {
  const sk = SKILLS[skillKey];
  if (!sk) return 1;
  return sk.dmgMult * (1 + (lv - 1) * 0.14);
}

export function getSkillDurationForLevel(skillKey: string, lv: number): number {
  const sk = SKILLS[skillKey];
  if (!sk) return 0;
  return sk.duration > 0 ? sk.duration + (lv - 1) * 1.0 : 0;
}

export function getSkillEffectDesc(key: string, lv: number): string {
  const sk = SKILLS[key];
  if (!sk) return '';
  const pct = Math.round(sk.dmgMult * (1 + (lv - 1) * 0.14) * 100);
  if (key === 'q') return `Bắn hỏa tinh tốc độ cao gây ${pct}% Võ Lực (tỉ lệ theo Xuất Chiêu, hết MP vẫn đánh thường).`;
  if (key === 'w') return `Phóng hỏa long xuyên mục tiêu và nổ diện rộng gây ${pct}% Võ Lực.`;
  if (key === 'e') return `Nổ vòng liên diễm quanh thân gây ${pct}% Võ Lực và đẩy lùi quái áp sát.`;
  if (key === 'r') return `Triệu hồi thiên hỏa giáng vùng mục tiêu gây ${pct}% Võ Lực, Thiêu Đốt 3s và Làm Chậm 45% (2.5s).`;
  if (key === 'f') return `Tăng +${20 + lv * 4}% Võ Lực & Diễm Sát, +${8 + lv * 2}% Bạo Kích và +${6 + lv * 2}% Xuyên Giáp.`;
  if (key === 'g') return `Tạo Hộ Hỏa Thuẫn hấp thụ ${19 + lv * 3}% Huyết Khí tối đa, tăng +${12 + lv * 4}% Khinh Thân & +${10 + lv * 4}% Xuất Chiêu.`;
  return '';
}
