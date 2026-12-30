import { z } from "zod";
export const LinkBody = z.object({ businessId: z.string().uuid(), zetioraSellerId: z.string().uuid(), storeSlug: z.string().min(1).max(120).optional(), ordersEnabled: z.boolean().optional() });
export const ProductItem = z.object({
 externalId: z.string().min(1).max(120), name: z.string().min(1).max(200).optional(),
 description: z.string().max(4000).nullish(), price: z.number().nonnegative().optional(),
 currency: z.string().max(10).default("TZS"), category: z.string().max(120).nullish(), sku: z.string().max(120).nullish(),
 stock: z.number().int().nonnegative().optional(), availability: z.enum(["IN_STOCK","OUT_OF_STOCK"]).optional(),
 imageUrl: z.string().url().nullish(), productUrl: z.string().url().nullish(), tags: z.array(z.string().max(60)).optional(), deleted: z.boolean().optional(),
}).refine(p => p.deleted || (p.name && p.price !== undefined), "Name and price required unless deleted");
export const SyncBody = z.object({ zetioraSellerId: z.string().uuid(), products: z.array(ProductItem).min(1).max(200) }).refine(b => new Set(b.products.map(p => p.externalId)).size === b.products.length, "Duplicate product IDs");
export const StatusBody = z.object({ zetioraOrderId: z.string().min(1).max(120), zetioraSellerId: z.string().uuid().optional(), status: z.string().min(1).max(40), message: z.string().min(1).max(1500), eventId: z.string().max(160).optional() });
export function mapOrderStatus(status: string): "PENDING" | "CONFIRMED" | "PROCESSING" | "COMPLETED" | "CANCELLED" | null {
 const s = status.toUpperCase();
 const map = { PENDING:"PENDING", PAID:"CONFIRMED", CONFIRMED:"CONFIRMED", PROCESSING:"PROCESSING", SHIPPED:"PROCESSING", DELIVERED:"COMPLETED", COMPLETED:"COMPLETED", CANCELLED:"CANCELLED" } as const;
 return map[s as keyof typeof map] ?? null;
}
export function syncedAvailability(p: { availability?: string | undefined; stock?: number | undefined }) { return p.availability ?? ((p.stock ?? 0) > 0 ? "IN_STOCK" : "OUT_OF_STOCK"); }
