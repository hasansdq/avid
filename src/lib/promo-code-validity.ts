export interface PromoCodeValidity {
  active: boolean;
  expiresAt: Date | null;
  maxUses: number;
  usedCount: number;
  value: number;
  valueType: string;
}
export function promoCodeUsable(code: PromoCodeValidity, now: Date): boolean {
  return code.active && (!code.expiresAt || code.expiresAt > now) &&
    (code.maxUses === 0 || code.usedCount < code.maxUses) && code.value > 0 &&
    (code.valueType === "amount" || (code.valueType === "percent" && code.value <= 100));
}
