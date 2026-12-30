import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LinkBody, SyncBody, StatusBody, mapOrderStatus, syncedAvailability } from "./zetiora";
// External backend schemas are independently migrated; privileged use is server-only.
type Client = SupabaseClient<any>;
export function secureEqual(a: string, b: string) { const x=Buffer.from(a),y=Buffer.from(b); return x.length===y.length && timingSafeEqual(x,y); }
export function validLink(seller: string, expires: number, signature: string, secret: string, now=Date.now()) {
 if (expires*1000<=now || expires*1000>now+10*60*1000) return false;
 return secureEqual(signature,createHmac("sha256",secret).update(`${seller}.${expires}`).digest("hex"));
}
export function json(data: unknown, status=200) { return Response.json(data,{status,headers:{"cache-control":"no-store"}}); }
export async function handleZetiora(request: Request, kind: "link"|"sync-products"|"order-status") {
 const secret=process.env["ZETIORA_SYNC_SECRET"];
 if(!secret) return json({ok:false,code:"NOT_CONFIGURED"},503);
 if(!secureEqual(request.headers.get("authorization")??"",`Bearer ${secret}`)) return json({ok:false,code:"UNAUTHORIZED"},401);
 const body=await request.json().catch(()=>null);
 const { supabaseAdmin }=await import("@/integrations/supabase/client.server"); const db=supabaseAdmin as Client;
 try {
 if(kind==="link") {
  const p=LinkBody.safeParse(body); if(!p.success)return json({ok:false,code:"INVALID_REQUEST"},400);
  const {businessId,zetioraSellerId,storeSlug,ordersEnabled}=p.data;
  const {data:biz,error:readError}=await db.from("businesses").select("id,zetiora_seller_id,marketplace_addon").eq("id",businessId).maybeSingle();
  if(readError)throw readError;
  if(!biz)return json({ok:false,code:"BUSINESS_NOT_FOUND"},404);
  if(!biz.marketplace_addon)return json({ok:false,code:"ADDON_REQUIRED"},403);
  if(biz.zetiora_seller_id && biz.zetiora_seller_id!==zetioraSellerId)return json({ok:false,code:"ALREADY_LINKED"},409);
  const {error}=await db.from("businesses").update({zetiora_seller_id:zetioraSellerId,...(storeSlug?{zetiora_store_slug:storeSlug}:{}),...(ordersEnabled!==undefined?{zetiora_orders_enabled:ordersEnabled}:{})}).eq("id",businessId);
  if(error)throw error;
  return json({ok:true,businessId});
 }
 if(kind==="sync-products") {
  const p=SyncBody.safeParse(body); if(!p.success)return json({ok:false,code:"INVALID_REQUEST"},400);
  const {data:biz,error}=await db.from("businesses").select("id,marketplace_addon,plan_expires_at").eq("zetiora_seller_id",p.data.zetioraSellerId).maybeSingle();
  if(error)throw error;
  if(!biz)return json({ok:false,code:"BUSINESS_NOT_LINKED"},404);
  if(!biz.marketplace_addon)return json({ok:false,code:"ADDON_REQUIRED"},403);
  if(biz.plan_expires_at && new Date(biz.plan_expires_at).getTime()<=Date.now())return json({ok:false,code:"SUBSCRIPTION_EXPIRED"},403);
  let upserted=0,deleted=0;
  // Sequential idempotent writes; a retry safely completes a partial batch.
  for(const item of p.data.products) {
   if(item.deleted){const r=await db.from("products").delete().eq("business_id",biz.id).eq("external_id",item.externalId);if(r.error)throw r.error;deleted++;continue;}
   const row={business_id:biz.id,external_id:item.externalId,name:item.name!,price:item.price!,currency:item.currency,description:item.description??null,category:item.category??null,sku:item.sku??null,stock:item.stock??0,availability:syncedAvailability(item),image_url:item.imageUrl??null,product_url:item.productUrl??null,tags:item.tags??[]};
   const r=await db.from("products").upsert(row,{onConflict:"business_id,external_id"});if(r.error)throw r.error;upserted++;
  }
  const r=await db.from("businesses").update({zetiora_last_sync_at:new Date().toISOString()}).eq("id",biz.id);if(r.error)throw r.error;
  return json({ok:true,upserted,deleted});
 }
 const p=StatusBody.safeParse(body);if(!p.success)return json({ok:false,code:"INVALID_REQUEST"},400);
 const status=mapOrderStatus(p.data.status);if(!status)return json({ok:true,skipped:true,reason:"UNKNOWN_STATUS"});
 const {data:order,error}=await db.from("orders").select("id,business_id,contact_id,conversation_id,status").eq("zetiora_order_id",p.data.zetioraOrderId).maybeSingle();if(error)throw error;
 if(!order)return json({ok:false,code:"ORDER_NOT_FOUND"},404);
 if(p.data.zetioraSellerId){const b=await db.from("businesses").select("zetiora_seller_id").eq("id",order.business_id).single();if(b.error)throw b.error;if(b.data.zetiora_seller_id!==p.data.zetioraSellerId)return json({ok:false,code:"SELLER_MISMATCH"},403);}
 const key=createHash("sha256").update(`${order.id}:${p.data.eventId??`${p.data.status}:${p.data.message}`}`).digest("hex");
 const seen=await db.from("zetiora_events").select("state").eq("event_key",key).maybeSingle();if(seen.error)throw seen.error;
 if(seen.data?.state==="SENT")return json({ok:true,sent:true,duplicate:true});
 const insert=await db.from("zetiora_events").upsert({event_key:key,business_id:order.business_id,order_id:order.id,status,message:p.data.message},{onConflict:"event_key",ignoreDuplicates:true});if(insert.error)throw insert.error;
 // Do not regress an order after completion/cancellation.
 const rank:Record<string,number>={PENDING:0,CONFIRMED:1,PROCESSING:2,COMPLETED:3,CANCELLED:3};
 if((rank[status]??0)>=(rank[order.status]??0) && !["COMPLETED","CANCELLED"].includes(order.status)) {const r=await db.from("orders").update({status}).eq("id",order.id);if(r.error)throw r.error;}
 const [contact,conv]=await Promise.all([db.from("contacts").select("phone").eq("id",order.contact_id).eq("business_id",order.business_id).maybeSingle(),db.from("conversations").select("whatsapp_account_id").eq("id",order.conversation_id).eq("business_id",order.business_id).maybeSingle()]);
 if(contact.error)throw contact.error;if(conv.error)throw conv.error;
 if(!contact.data?.phone||!conv.data?.whatsapp_account_id)return json({ok:false,sent:false,code:"NO_WHATSAPP_ROUTE"},409);
 const {sendWhatsappText}=await import("./whatsapp.server");
 const sent=await sendWhatsappText({businessId:order.business_id,accountId:conv.data.whatsapp_account_id,phone:contact.data.phone,message:p.data.message,idempotencyKey:key});
 if(!sent.ok)return json({ok:false,sent:false,code:"SEND_FAILED"},503);
 const msg=await db.from("messages").insert({business_id:order.business_id,conversation_id:order.conversation_id,sender_type:"AI",message_type:"TEXT",content:p.data.message,external_id:`zetiora:${key}`,metadata:{kind:"order_status",status,zetioraOrderId:p.data.zetioraOrderId}});if(msg.error)throw msg.error;
 const done=await db.from("zetiora_events").update({state:"SENT"}).eq("event_key",key);if(done.error)throw done.error;
 return json({ok:true,sent:true});
 }catch(error){ console.error("Zetiora integration failed",error);return json({ok:false,code:"INTEGRATION_FAILED"},500); }
}
export async function syncZetioraOrder(db:Client,orderId:string,businessId:string) {
 const {data:order,error}=await db.from("orders").select("*").eq("id",orderId).eq("business_id",businessId).single();if(error)throw error;
 if(order.zetiora_order_id)return {ok:true,paymentUrl:order.zetiora_payment_url};
 if(!order.zetiora_sync_payload)return {ok:false,message:"Hakuna taarifa za sync."};
 const url=process.env["ZETIORA_WEBHOOK_URL"],secret=process.env["ZETIORA_SYNC_SECRET"];
 try {
  if(!url||!secret)throw new Error("Muunganiko wa Marketplace haujasanidiwa.");
  if(new URL(url).protocol!=="https:")throw new Error("Webhook must use HTTPS");
  const resp=await fetch(url,{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${secret}`,"idempotency-key":order.id},body:JSON.stringify(order.zetiora_sync_payload),signal:AbortSignal.timeout(15000)});
  const payload=await resp.json().catch(()=>null);
  if(!resp.ok||!payload?.ok||!payload.zetioraOrderId)throw new Error("Marketplace haijathibitisha oda; jaribu sync tena.");
  const paymentUrl=payload.paymentUrl && new URL(payload.paymentUrl).protocol==="https:" ? String(payload.paymentUrl):null;
  const r=await db.from("orders").update({zetiora_order_id:String(payload.zetioraOrderId),zetiora_payment_url:paymentUrl,zetiora_sync_state:"SYNCED",zetiora_sync_error:null}).eq("id",order.id);if(r.error)throw r.error;
  return {ok:true,paymentUrl};
 }catch(error){const message=error instanceof Error?error.message:"Sync failed";const r=await db.from("orders").update({zetiora_sync_state:"FAILED",zetiora_sync_error:message}).eq("id",order.id);if(r.error)throw r.error;return {ok:false,message};}
}
