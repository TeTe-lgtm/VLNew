import { rand } from './isoMath';

export interface DamageRollResult {
  finalDmg: number;
  isCrit: boolean;
  isCounter: boolean;
}

/**
 * Pure server-ready Wuxia damage formula for player attacks against monsters/players.
 */
export function computePlayerDamage(
  stats: any,
  target: { element: string; armor?: number; isBoss?: boolean },
  dmgMult: number,
  fromSetProc = false
): DamageRollResult {
  const rawBase = (stats.atk * 0.85 + stats.fireDmg * 0.72) * dmgMult;
  const variance = rand(0.92, 1.08);
  const isCounter = target.element === 'Hàn Thiết';
  const counterMult = isCounter ? 1.15 : 1.0;

  const effArmor = Math.max(0, (target.armor || 0) * (1 - stats.armorPenPct / 100));
  const armorMit = 120 / (120 + effArmor);
  const bossToughness = target.isBoss ? 0.85 : 1.0;

  const isCrit = !fromSetProc && Math.random() * 100 < stats.critPct;
  const critMult = isCrit ? stats.critDmgPct / 100 : 1.0;

  const finalDmg = Math.max(
    1,
    Math.round(rawBase * variance * counterMult * armorMit * bossToughness * critMult)
  );
  return { finalDmg, isCrit, isCounter };
}

export function computeMonsterHitDamage(
  stats: any,
  mobAtk: number,
  isBossHeavy = false
): { rawHit: number; isBossCrit: boolean } {
  const heroMit = 100 / (100 + Math.max(0, stats.def * 1.15));
  const isBossCrit = isBossHeavy && Math.random() < 0.25;
  const rawHit = Math.max(
    3,
    Math.round(
      mobAtk *
        rand(0.88, 1.12) *
        (isBossCrit ? 1.38 : isBossHeavy ? 1.12 : 1.0) *
        heroMit *
        (1 - stats.elemResPct / 100)
    )
  );
  return { rawHit, isBossCrit };
}
