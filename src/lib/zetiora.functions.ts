import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const BusinessInput=z.object({businessId:z.string().uuid()});
export const linkZetioraStore=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((d:unknown)=>BusinessInput.extend({sellerId:z.string().uuid(),expires:z.number().int(),signature:z.string().length(64)}).parse(d))
.handler(async({data,context})=>{
 const biz=await context.supabase.from("businesses").select("owner_id").eq("id",data.businessId).single();
 if(biz.error||biz.data.owner_id!==context.userId)throw new Error("Mmiliki pekee anaweza kuunganisha duka.");
 const {validLink}=await import("./zetiora.server"); const secret=process.env["ZETIORA_SYNC_SECRET"];
 if(!secret||!validLink(data.sellerId,data.expires,data.signature,secret))throw new Error("Link si halali au imeisha muda. Fungua link mpya kutoka Zetiora.");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const db=supabaseAdmin as any;
 const b=await db.from("businesses").select("marketplace_addon,zetiora_seller_id").eq("id",data.businessId).single();if(b.error)throw b.error;
 if(!b.data.marketplace_addon)throw new Error("Washa Marketplace add-on baada ya malipo kuthibitishwa.");
 if(b.data.zetiora_seller_id && b.data.zetiora_seller_id!==data.sellerId)throw new Error("Biashara tayari imeunganishwa na duka lingine.");
 const r=await db.from("businesses").update({zetiora_seller_id:data.sellerId}).eq("id",data.businessId);if(r.error)throw r.error;
 return {ok:true};
});
export const retryZetioraOrder=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((d:unknown)=>BusinessInput.extend({orderId:z.string().uuid()}).parse(d))
.handler(async({data,context})=>{
 const {data:biz,error}=await context.supabase.from("businesses").select("owner_id").eq("id",data.businessId).single();if(error||biz.owner_id!==context.userId)throw new Error("Forbidden");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const {syncZetioraOrder}=await import("./zetiora.server");return syncZetioraOrder(supabaseAdmin as any,data.orderId,data.businessId);
});
export const weeklyShopReport=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((d:unknown)=>BusinessInput.parse(d)).handler(async({data,context})=>{
 const {data:biz,error}=await context.supabase.from("businesses").select("plan_id").eq("id",data.businessId).single();if(error)throw error;
 const {getPlan}=await import("./plans");if(!getPlan(biz.plan_id).weeklyReport)throw new Error("Ripoti ya wiki inahitaji Growth au Business.");
 const start=new Date(Date.now()-7*86400000).toISOString();
 const r=await context.supabase.rpc("shop_weekly_report",{b:data.businessId,since:start});if(r.error)throw r.error;
 const row=(r.data&&typeof r.data==="object"&&!Array.isArray(r.data)?r.data:{}) as Record<string,unknown>;
 const n=(k:string)=>{const v=Number(row[k]);return Number.isFinite(v)?v:0;};
 return {orders:n("orders"),revenue:n("revenue"),customers:n("customers"),bookings:n("bookings")};
});
