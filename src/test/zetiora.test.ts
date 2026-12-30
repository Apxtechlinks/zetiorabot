import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { mapOrderStatus, SyncBody } from "@/lib/zetiora";
import { validLink } from "@/lib/zetiora.server";

const SECRET = "test-secret";
const SELLER = "3f0f6f5e-6a55-4e0b-9a0b-1f5f1a6f0c11";
const NOW = Date.parse("2026-06-01T12:00:00Z");
const sign = (seller: string, expires: number, secret = SECRET) =>
  createHmac("sha256", secret).update(`${seller}.${expires}`).digest("hex");

describe("Marketplace store link", () => {
  const expires = NOW / 1000 + 300;

  it("accepts a link signed with the shared secret", () => {
    expect(validLink(SELLER, expires, sign(SELLER, expires), SECRET, NOW)).toBe(true);
  });

  it("rejects a link signed for another seller or with another secret", () => {
    const other = "9b0f6f5e-6a55-4e0b-9a0b-1f5f1a6f0c22";
    expect(validLink(other, expires, sign(SELLER, expires), SECRET, NOW)).toBe(false);
    expect(validLink(SELLER, expires, sign(SELLER, expires, "wrong"), SECRET, NOW)).toBe(false);
  });

  it("rejects an expired link and one valid for more than 10 minutes", () => {
    const past = NOW / 1000 - 1;
    const far = NOW / 1000 + 601;
    expect(validLink(SELLER, past, sign(SELLER, past), SECRET, NOW)).toBe(false);
    expect(validLink(SELLER, far, sign(SELLER, far), SECRET, NOW)).toBe(false);
  });
});

describe("Marketplace order status", () => {
  it("maps shipped to processing and delivered to completed", () => {
    expect(mapOrderStatus("SHIPPED")).toBe("PROCESSING");
    expect(mapOrderStatus("delivered")).toBe("COMPLETED");
    expect(mapOrderStatus("PAID")).toBe("CONFIRMED");
  });

  it("ignores a status it does not know", () => {
    expect(mapOrderStatus("REFUND_REQUESTED")).toBeNull();
  });
});

describe("Marketplace product sync", () => {
  it("rejects the same product twice in one batch", () => {
    const product = { externalId: "p1", name: "Viatu", price: 25000 };
    expect(SyncBody.safeParse({ zetioraSellerId: SELLER, products: [product, product] }).success).toBe(false);
    expect(SyncBody.safeParse({ zetioraSellerId: SELLER, products: [product] }).success).toBe(true);
  });

  it("needs a name and price unless the product is being deleted", () => {
    const body = (p: object) => SyncBody.safeParse({ zetioraSellerId: SELLER, products: [p] }).success;
    expect(body({ externalId: "p1" })).toBe(false);
    expect(body({ externalId: "p1", deleted: true })).toBe(true);
  });
});
