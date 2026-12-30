import { describe, expect, it } from "vitest";

import { canAddProduct, canSendAiReply, getPlan, isExpired, subscriptionPrice } from "@/lib/plans";

describe("subscription plans", () => {
  it("charges the agreed monthly prices", () => {
    expect(subscriptionPrice("STARTER", false, false)).toBe(19000);
    expect(subscriptionPrice("GROWTH", false, false)).toBe(39000);
    expect(subscriptionPrice("BUSINESS", false, false)).toBe(89000);
  });

  it("adds TZS 20,000 a month for the Marketplace add-on on any plan", () => {
    expect(subscriptionPrice("STARTER", false, true)).toBe(39000);
    expect(subscriptionPrice("GROWTH", false, true)).toBe(59000);
    expect(subscriptionPrice("BUSINESS", false, true)).toBe(109000);
  });

  it("charges 10 months for a year", () => {
    expect(subscriptionPrice("GROWTH", true, false)).toBe(390000);
    expect(subscriptionPrice("BUSINESS", true, true)).toBe(1090000);
  });

  it("limits products to 5, 15, 50 and 200", () => {
    expect(canAddProduct("FREE_TRIAL", 4)).toBe(true);
    expect(canAddProduct("FREE_TRIAL", 5)).toBe(false);
    expect(canAddProduct("STARTER", 15)).toBe(false);
    expect(canAddProduct("GROWTH", 49)).toBe(true);
    expect(canAddProduct("GROWTH", 50)).toBe(false);
    expect(canAddProduct("BUSINESS", 199)).toBe(true);
    expect(canAddProduct("BUSINESS", 200)).toBe(false);
  });

  it("gives Business 2 WhatsApp numbers and 3 staff, and the others 1 number and no staff", () => {
    expect(getPlan("BUSINESS").maxWhatsapp).toBe(2);
    expect(getPlan("BUSINESS").maxStaff).toBe(3);
    for (const id of ["FREE_TRIAL", "STARTER", "GROWTH"]) {
      expect(getPlan(id).maxWhatsapp).toBe(1);
      expect(getPlan(id).maxStaff).toBe(0);
    }
  });

  it("keeps orders, bookings and the weekly report off Starter, and branches for Business only", () => {
    expect(getPlan("STARTER").orders).toBe(false);
    expect(getPlan("STARTER").bookings).toBe(false);
    expect(getPlan("STARTER").weeklyReport).toBe(false);
    expect(getPlan("GROWTH").orders).toBe(true);
    expect(getPlan("GROWTH").bookings).toBe(true);
    expect(getPlan("GROWTH").weeklyReport).toBe(true);
    expect(getPlan("GROWTH").branches).toBe(false);
    expect(getPlan("BUSINESS").branches).toBe(true);
  });

  it("ends the free trial after 3 days", () => {
    const started = new Date("2026-01-01T00:00:00Z");
    const sub = { plan_id: "FREE_TRIAL", plan_started_at: started.toISOString() };
    expect(isExpired(sub, new Date("2026-01-03T23:00:00Z"))).toBe(false);
    expect(isExpired(sub, new Date("2026-01-04T00:00:00Z"))).toBe(true);
  });

  it("caps AI replies at 20 on the free trial only", () => {
    const now = new Date("2026-01-02T00:00:00Z");
    const base = { plan_started_at: "2026-01-01T00:00:00Z" };
    expect(canSendAiReply({ ...base, plan_id: "FREE_TRIAL", ai_replies_used: 19 }, now)).toBe(true);
    expect(canSendAiReply({ ...base, plan_id: "FREE_TRIAL", ai_replies_used: 20 }, now)).toBe(false);
    expect(canSendAiReply({ ...base, plan_id: "STARTER", ai_replies_used: 100000 }, now)).toBe(true);
  });
});
