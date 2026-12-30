import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { getPlan } from "./plans";

const BusinessInput = z.object({ businessId: z.string().uuid() });

export interface StaffMember {
  id: string;
  userId: string;
  role: "OWNER" | "MEMBER";
  fullName: string | null;
  email: string | null;
  createdAt: string;
}

export type StaffResult = { ok: true } | { ok: false; message: string };

export const listStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => BusinessInput.parse(d))
  .handler(async ({ data, context }): Promise<StaffMember[]> => {
    // Row-level security returns rows only to people who belong to this business.
    const members = await context.supabase
      .from("business_members")
      .select("id, user_id, role, created_at")
      .eq("business_id", data.businessId)
      .order("created_at", { ascending: true });
    if (members.error) throw new Error(members.error.message);
    if (members.data.length === 0) return [];

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, email")
      .in(
        "id",
        members.data.map((m) => m.user_id),
      );
    if (profiles.error) throw new Error(profiles.error.message);
    const byId = new Map(profiles.data.map((p) => [p.id, p]));

    return members.data.map((m) => ({
      id: m.id,
      userId: m.user_id,
      role: m.role,
      fullName: byId.get(m.user_id)?.full_name ?? null,
      email: byId.get(m.user_id)?.email ?? null,
      createdAt: m.created_at,
    }));
  });

export const addStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    BusinessInput.extend({ email: z.string().trim().toLowerCase().email().max(255) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<StaffResult> => {
    const biz = await context.supabase
      .from("businesses")
      .select("owner_id, plan_id")
      .eq("id", data.businessId)
      .single();
    if (biz.error || biz.data.owner_id !== context.userId) {
      return { ok: false, message: "Only the business owner can add staff." };
    }
    const plan = getPlan(biz.data.plan_id);
    if (plan.maxStaff === 0) {
      return { ok: false, message: "Staff accounts are part of the Business plan." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profile = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.email.replace(/[\\%_]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    if (profile.error) throw new Error(profile.error.message);
    if (!profile.data) {
      return {
        ok: false,
        message: "No account uses that email yet. Ask them to register first, then add them here.",
      };
    }
    if (profile.data.id === context.userId) {
      return { ok: false, message: "You are already the owner of this business." };
    }

    // Inserted as the owner: the database checks ownership and the plan's staff limit.
    const inserted = await context.supabase
      .from("business_members")
      .insert({ business_id: data.businessId, user_id: profile.data.id, role: "MEMBER" });
    if (inserted.error) {
      if (inserted.error.code === "23505") {
        return { ok: false, message: "That person is already on your staff." };
      }
      console.error("addStaff failed", inserted.error);
      return { ok: false, message: `Your plan allows ${plan.maxStaff} staff. Remove one to add another.` };
    }
    return { ok: true };
  });

export const removeStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => BusinessInput.extend({ memberId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<StaffResult> => {
    const biz = await context.supabase
      .from("businesses")
      .select("owner_id")
      .eq("id", data.businessId)
      .single();
    if (biz.error || biz.data.owner_id !== context.userId) {
      return { ok: false, message: "Only the business owner can remove staff." };
    }
    const removed = await context.supabase
      .from("business_members")
      .delete()
      .eq("id", data.memberId)
      .eq("business_id", data.businessId)
      .eq("role", "MEMBER");
    if (removed.error) throw new Error(removed.error.message);
    return { ok: true };
  });
