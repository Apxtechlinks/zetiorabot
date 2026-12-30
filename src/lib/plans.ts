/** WhatsApp AI Shop plans. Paid AI replies have no quota. */
export interface Plan {
  id: string; name: string; price: number; durationDays: number; durationLabel: string;
  maxProducts: number; maxAiReplies: number | null; maxWhatsapp: number; maxStaff: number;
  orders: boolean; bookings: boolean; branches: boolean; weeklyReport: boolean; features: string[];
}
export const MARKETPLACE_PRICE = 20000;
export const PLANS: Plan[] = [
  { id: "FREE_TRIAL", name: "Free Trial", price: 0, durationDays: 3, durationLabel: "Siku 3", maxProducts: 5, maxAiReplies: 20, maxWhatsapp: 1, maxStaff: 0, orders: true, bookings: true, branches: false, weeklyReport: false, features: ["Siku 3 BURE", "Majibu 20 ya AI", "Masharti ya majaribio ya sasa"] },
  { id: "STARTER", name: "Starter", price: 19000, durationDays: 30, durationLabel: "Mwezi 1", maxProducts: 15, maxAiReplies: null, maxWhatsapp: 1, maxStaff: 0, orders: false, bookings: false, branches: false, weeklyReport: false, features: ["AI inajibu: Bei, Stock, Masaa, Location, Delivery", "AI ikishindwa, inakupeleka kwa mmiliki", "Wateja wanahifadhiwa"] },
  { id: "GROWTH", name: "Growth", price: 39000, durationDays: 30, durationLabel: "Mwezi 1", maxProducts: 50, maxAiReplies: null, maxWhatsapp: 1, maxStaff: 0, orders: true, bookings: true, branches: false, weeklyReport: true, features: ["Kila kitu cha Starter", "AI inachukua oda kamili + inatuma risiti", "AI inachukua booking ya huduma", "Ripoti ya wiki"] },
  { id: "BUSINESS", name: "Business", price: 89000, durationDays: 30, durationLabel: "Mwezi 1", maxProducts: 200, maxAiReplies: null, maxWhatsapp: 2, maxStaff: 3, orders: true, bookings: true, branches: true, weeklyReport: true, features: ["Kila kitu cha Growth", "Wafanyakazi 3", "AI inajua matawi / bei tofauti"] },
];
export function getPlan(id: string | null | undefined): Plan { return PLANS.find(p => p.id === id) ?? PLANS[0]!; }
export interface SubscriptionInfo { plan_id?: string | null; plan_started_at?: string | null; plan_expires_at?: string | null; ai_replies_used?: number | null; created_at?: string | null; billing_cycle?: string | null; marketplace_addon?: boolean; pending_plan_id?: string | null; }
export function expiresAt(sub: SubscriptionInfo): Date {
  if (sub.plan_expires_at) return new Date(sub.plan_expires_at);
  const start = new Date(sub.plan_started_at ?? sub.created_at ?? Date.now());
  return new Date(start.getTime() + getPlan(sub.plan_id).durationDays * 86400000);
}
export function isExpired(sub: SubscriptionInfo, now = new Date()): boolean { return expiresAt(sub).getTime() <= now.getTime(); }
export function canAddProduct(id: string | null | undefined, count: number): boolean { return count < getPlan(id).maxProducts; }
export function canSendAiReply(sub: SubscriptionInfo, now = new Date()): boolean {
  if (isExpired(sub, now)) return false;
  const max = getPlan(sub.plan_id).maxAiReplies;
  return max === null || (sub.ai_replies_used ?? 0) < max;
}
export function subscriptionPrice(id: string, annual: boolean, marketplace: boolean): number {
  const p = getPlan(id); return (p.price + (marketplace ? MARKETPLACE_PRICE : 0)) * (annual ? 10 : 1);
}
export function formatTzs(n: number) { return `TZS ${new Intl.NumberFormat("en-US").format(n)}`; }
