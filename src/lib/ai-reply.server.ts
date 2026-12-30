/**
 * Server-only AI sales pipeline: catalog search, cart, orders, receipts,
 * product photos and human handoff, backed by the database.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getPlan } from "@/lib/plans";
import type { Database } from "@/integrations/supabase/types";
import { generateSalesReply, type AiReplyResult } from "@/lib/gemini.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<Database> | SupabaseClient<any>;

export interface OutboundMedia {
  type: "image";
  url: string;
  caption: string;
}

export interface CartItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  image_url: string | null;
}

export interface BuildAiReplyInput {
  businessId: string;
  conversationId: string;
  contactId: string;
  customerPhone: string;
  customerName: string | null;
  customerMessage: string;
  messageId?: string;
}

export type SalesReply =
  | {
      ok: true;
      text: string;
      model: string;
      media: OutboundMedia[];
      receipt: string | null;
      shownProductIds: string[];
      shown: { id: string; name: string }[];
      handoff: boolean;
    }
  | Extract<AiReplyResult, { ok: false }>;

const STOP = new Set(["the", "and", "for", "you", "naomba", "nataka", "bei", "gani", "je", "na", "ya", "wa", "kwa", "ni", "mna", "ipo", "zipo", "hii", "hiyo"]);
const ALIASES: Record<string, string[]> = {
  nguo: ["dress", "shirt", "gauni", "suruali", "tshirt"],
  viatu: ["shoes", "sneakers", "raba", "sandals", "kiatu"],
  kiatu: ["shoes", "sneakers", "raba", "viatu"],
  atu: ["shoes", "sneakers", "raba", "kiatu", "viatu"],
  gauni: ["dress", "magauni"],
  simu: ["phone", "iphone", "samsung"],
  saa: ["watch"],
};

const BROWSE = new Set(["bidhaa", "katalogi", "catalog", "products", "vitu", "nini", "zote", "all", "menu", "list", "orodha"]);
const PREFIXES = ["vi", "ki", "ma", "mi", "mu", "wa", "m"];

/** Swahili-aware stems: kiatu/viatu -> atu, gauni/magauni -> gauni, shoes -> shoe. */
function stem(w: string) {
  let x = w;
  for (const p of PREFIXES) if (x.length > p.length + 2 && x.startsWith(p)) { x = x.slice(p.length); break; }
  if (x.length > 4 && x.endsWith("es")) x = x.slice(0, -2);
  else if (x.length > 3 && x.endsWith("s")) x = x.slice(0, -1);
  return x;
}

function terms(q: string) {
  const raw = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !STOP.has(w) && !BROWSE.has(w));
  const out = new Set<string>();
  raw.forEach((t) => {
    out.add(t);
    out.add(stem(t));
    (ALIASES[t] ?? ALIASES[stem(t)] ?? []).forEach((a) => out.add(a));
  });
  return [...out].filter((t) => t.length >= 2);
}

export function formatTzs(n: number, currency = "TZS") {
  return `${currency} ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n)}`;
}

export function cartTotal(items: CartItem[]) {
  return items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
}

export function buildReceipt(o: {
  orderNumber: string;
  customer: string;
  address: string;
  date: Date;
  items: CartItem[];
  currency: string;
  paymentMethod: string | null;
  businessName: string;
}) {
  const lines = o.items.map((i) => `• ${i.name} × ${i.quantity} — ${formatTzs(i.unit_price * i.quantity, o.currency)}`).join("\n");
  const d = o.date.toLocaleString("en-GB", { timeZone: "Africa/Dar_es_Salaam", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return [
    `🧾 *RISITI YA ODA* — ${o.businessName}`,
    ``,
    `📌 Namba ya Oda: *${o.orderNumber}*`,
    `👤 Mteja: ${o.customer}`,
    `📍 Mahali pa kupeleka: ${o.address}`,
    `📅 Tarehe: ${d}`,
    ``,
    `🛒 Bidhaa:`,
    lines,
    ``,
    `💰 *JUMLA KUU: ${formatTzs(cartTotal(o.items), o.currency)}*`,
    `💳 Malipo: ${o.paymentMethod || "Tutawasiliana nawe kuhusu malipo"}`,
    `📦 Hali: Inasubiri uthibitisho`,
    ``,
    `🙏 Asante kwa kuagiza nasi!`,
  ].join("\n");
}

export async function buildAiReply(supabaseIn: Client, input: BuildAiReplyInput): Promise<SalesReply> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = supabaseIn as SupabaseClient<any>;
  const { businessId, conversationId, contactId } = input;

  const [businessRes, settingsRes, promptRes, knowledgeRes, historyRes, cartRes] = await Promise.all([
    supabase.from("businesses").select("*").eq("id", businessId).maybeSingle(),
    supabase.from("business_settings").select("*").eq("business_id", businessId).maybeSingle(),
    supabase.from("ai_prompts").select("*").eq("business_id", businessId).maybeSingle(),
    supabase.from("knowledge_base").select("title, category, content").eq("business_id", businessId).eq("status", "PUBLISHED").limit(100),
    supabase.from("messages").select("sender_type, content, metadata").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(16),
    supabase.from("carts").select("items").eq("business_id", businessId).eq("contact_id", contactId).maybeSingle(),
  ]);

  const business = businessRes.data;
  if (!business) return { ok: false, code: "UPSTREAM_ERROR", message: "Business not found" };
  if (cartRes.error) return {ok:false,code:"UPSTREAM_ERROR",message:"Kikapu hakikusomeka. Jaribu tena; hakijafutwa."};
  const plan = getPlan(business.plan_id);
  const settings = settingsRes.data;
  const prompt = promptRes.data;
  const businessName = settings?.business_name ?? business.name;

  let cart: CartItem[] = Array.isArray(cartRes.data?.items) ? (cartRes.data!.items as CartItem[]) : [];
  const saveCart = async () => {
    const {error} = await supabase.from("carts").upsert(
      { business_id: businessId, contact_id: contactId, items: cart, updated_at: new Date().toISOString() },
      { onConflict: "business_id,contact_id" },
    );
    if(error) throw new Error("Kikapu hakikuhifadhiwa. Jaribu tena.");
  };

  const historyRows = (historyRes.data ?? []).slice(1).reverse(); // newest row is the message just stored
  const recentShown: { id: string; name: string }[] = [];
  for (const row of [...historyRows].reverse()) {
    const ids = (row.metadata as { shown?: { id: string; name: string }[] } | null)?.shown;
    if (ids?.length) { recentShown.push(...ids); if (recentShown.length >= 8) break; }
  }

  const media: OutboundMedia[] = [];
  const shown = new Map<string, { id: string; name: string }>();
  let receipt: string | null = null;
  let handoff = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const showProduct = (p: any) => {
    if (shown.has(p.id)) return;
    shown.set(p.id, { id: p.id, name: p.name });
    if (p.image_url && media.length < 5) {
      media.push({
        type: "image",
        url: p.image_url,
        caption: [`🛍️ *${p.name}*`, `💰 ${formatTzs(Number(p.price), p.currency)}`, `📦 ${p.availability === "IN_STOCK" ? "Inapatikana" : p.availability === "PREORDER" ? "Pre-order" : "Imeisha kwa sasa"}`, p.description ?? "", p.product_url ?? ""].filter(Boolean).join("\n"),
      });
    }
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const productPayload = (p: any) => ({ id: p.id, name: p.name, price: p.price, currency: p.currency, availability: p.availability, in_stock: p.availability !== "OUT_OF_STOCK", ...(Number(p.stock) > 0 ? { stock_left: Number(p.stock) } : {}), description: p.description, category: p.category, product_url: p.product_url, has_image: Boolean(p.image_url) });
  const getProduct = async (id: string) =>
    (await supabase.from("products").select("*").eq("business_id", businessId).eq("id", id).maybeSingle()).data;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const executeTool = async (name: string, a: any): Promise<unknown> => {
    switch (name) {
      case "search_products": {
        const { data } = await supabase.from("products").select("*").eq("business_id", businessId).limit(500);
        const t = terms(String(a.query ?? ""));
        const max = Math.min(8, Math.max(1, Number(a.max_results ?? 4)));
        const ranked = (data ?? [])
          .map((p) => {
            const name = String(p.name).toLowerCase();
            const hay = `${name} ${p.description ?? ""} ${p.category ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
            const score = t.reduce((s, w) => s + (name.includes(w) ? 4 : hay.includes(w) ? 1 : 0), 0);
            return { p, score: score + (p.availability === "OUT_OF_STOCK" ? 0 : 0.5) };
          })
          .filter((x) => x.score >= 1 || t.length === 0)
          .sort((x, y) => y.score - x.score)
          .slice(0, max)
          .map((x) => x.p);
        ranked.forEach(showProduct);
        if (!ranked.length) {
          const fallback = (data ?? []).filter((p) => p.availability !== "OUT_OF_STOCK").slice(0, 4);
          fallback.forEach(showProduct);
          return { ok: true, exact_match: false, note: "No exact match. These are other available products; offer them instead of saying the shop has nothing.", products: fallback.map(productPayload) };
        }
        return { ok: true, products: ranked.map(productPayload) };
      }
      case "get_product": {
        const p = await getProduct(String(a.product_id ?? ""));
        if (!p) return { ok: false, error: "Product not found" };
        showProduct(p);
        return { ok: true, product: productPayload(p) };
      }
      case "get_cart":
        return { ok: true, items: cart, total: cartTotal(cart) };
      case "add_to_cart": {
        const p = await getProduct(String(a.product_id ?? ""));
        if (!p) return { ok: false, error: "Product not found" };
        if (p.availability === "OUT_OF_STOCK") return { ok: false, error: "Product is out of stock" };
        const qty = Math.max(1, Math.floor(Number(a.quantity ?? 1)));
        const line = cart.find((i) => i.product_id === p.id);
        const next = (line?.quantity ?? 0) + qty;
        if (Number(p.stock) > 0 && next > Number(p.stock)) return { ok: false, error: `Only ${p.stock} available` };
        if (line) line.quantity = next;
        else cart.push({ product_id: p.id, name: p.name, quantity: qty, unit_price: Number(p.price), image_url: p.image_url });
        await saveCart();
        return { ok: true, items: cart, total: cartTotal(cart) };
      }
      case "update_cart":
      case "remove_from_cart": {
        const id = String(a.product_id ?? "");
        const qty = name === "remove_from_cart" ? 0 : Math.max(0, Math.floor(Number(a.quantity ?? 0)));
        if (qty === 0) cart = cart.filter((i) => i.product_id !== id);
        else {
          const line = cart.find((i) => i.product_id === id);
          if (!line) return { ok: false, error: "Item not in cart" };
          line.quantity = qty;
        }
        await saveCart();
        return { ok: true, items: cart, total: cartTotal(cart) };
      }
      case "create_order": {
        if (!cart.length && a.product_id) {
          const p = await getProduct(String(a.product_id));
          if (p && p.availability !== "OUT_OF_STOCK") {
            cart.push({ product_id: p.id, name: p.name, quantity: Math.max(1, Math.floor(Number(a.quantity ?? 1))), unit_price: Number(p.price), image_url: p.image_url });
          }
        }
        if (!cart.length) return { ok: false, error: "Cart is empty. Call add_to_cart with the product the customer wants (use RECENTLY SHOWN PRODUCTS), then call create_order again." };
        if (!plan.orders) return {ok:false,error:"Kifurushi hiki hakina oda kamili. Mhamishie mmiliki kwa handoff_to_human."};
        await saveCart();
        const paymentMethod = (a.payment_method as string) || settings?.payment_methods || null;
        const address = String(a.delivery_address ?? "").trim();
        const {data:order,error} = await supabase.rpc("place_shop_order",{b:businessId,c:contactId,v:conversationId,source_id:input.messageId??null,address,payment:paymentMethod,order_notes:(a.notes as string)??null});
        if(error || !order) return {ok:false,error:error?.message??"Oda haikuhifadhiwa"};
        const customer = (a.customer_name as string) || input.customerName || input.customerPhone;
        const lines:CartItem[] = order.items ?? cart;
        let paymentUrl:string|null=null;
        let syncFailed=false;
        if(business.zetiora_seller_id && business.marketplace_addon && business.zetiora_orders_enabled!==false) {
          const prod=await supabase.from("products").select("id,external_id").eq("business_id",businessId).in("id",lines.map(i=>i.product_id));
          if(prod.error) return {ok:false,error:"Oda imehifadhiwa lakini taarifa za Marketplace hazikusomeka."};
          const ids=new Map<string,string>((prod.data??[]).map((p:any)=>[p.id,String(p.external_id)]));
          const payload={zetioraSellerId:business.zetiora_seller_id,externalOrderNumber:order.order_number,externalOrderId:order.id,customerName:customer,customerPhone:input.customerPhone,deliveryAddress:address,paymentMethod,notes:a.notes??null,items:lines.map(i=>({externalId:ids.get(i.product_id),quantity:i.quantity,unitPrice:i.unit_price}))};
          const saved=await supabase.from("orders").update({zetiora_sync_payload:payload,zetiora_sync_state:"PENDING"}).eq("id",order.id);if(saved.error)throw saved.error;
          const {syncZetioraOrder}=await import("./zetiora.server");const synced=await syncZetioraOrder(supabase,order.id,businessId);
          paymentUrl=synced.ok? synced.paymentUrl??null:null;syncFailed=!synced.ok;
        }
        if(a.customer_name)await supabase.from("contacts").update({name:customer}).eq("id",contactId);
        await supabase.from("contacts").update({stage:"ORDERED"}).eq("id",contactId);
        receipt=buildReceipt({orderNumber:order.order_number,customer,address,date:new Date(),items:lines,currency:order.currency,paymentMethod,businessName});
        if(paymentUrl)receipt+=`\n\n💳 Lipa kwa usalama hapa:\n${paymentUrl}`;
        if(syncFailed)receipt+="\n\nOda imehifadhiwa hapa; Marketplace bado haijathibitisha. Mmiliki anaweza kujaribu sync tena. Jumla ya mwisho itaonekana kwenye malipo ya Marketplace.";
        cart=[];
        return {ok:true,order_number:order.order_number,total:order.total,marketplace_synced:!syncFailed,note:"Receipt is sent automatically. Do not claim paid or shipped."};
      }
      case "get_order_status": {
        const { data } = await supabase.from("orders").select("order_number, status, total, currency, created_at").eq("business_id", businessId).eq("contact_id", contactId).order("created_at", { ascending: false }).limit(5);
        return { ok: true, orders: data ?? [] };
      }
      case "create_booking": {
        if(!plan.bookings)return {ok:false,error:"Booking inahitaji Growth au Business."};
        const date=new Date(String(a.starts_at??""));
        if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now())return {ok:false,error:"Tarehe na saa ya baadaye inahitajika; timezone +03:00."};
        const service=String(a.service??"").trim();if(!service)return {ok:false,error:"Jina la huduma linahitajika."};
        const r=await supabase.from("bookings").upsert({business_id:businessId,contact_id:contactId,conversation_id:conversationId,service,starts_at:date.toISOString(),notes:String(a.notes??"")},{onConflict:"conversation_id,service,starts_at"}).select("id,status").single();
        return r.error?{ok:false,error:r.error.message}:{ok:true,booking:r.data,note:"Booking request is PENDING owner confirmation, not guaranteed availability."};
      }
      case "get_branches": {
        if(!plan.branches)return {ok:false,error:"Matawi yanahitaji Business."};
        const r=await supabase.from("shop_branches").select("name,location,price_notes").eq("business_id",businessId);return r.error?{ok:false,error:r.error.message}:{ok:true,branches:r.data};
      }
      case "handoff_to_human":
        handoff = true;
        await supabase.from("conversations").update({ ai_mode: "HUMAN_ACTIVE" }).eq("id", conversationId);
        return { ok: true, message: "A staff member will continue the chat." };
      default:
        return { ok: false, error: "Unknown tool" };
    }
  };

  const knowledge = (knowledgeRes.data ?? []).slice(0, 30).map((k) => `- [${k.category}] ${k.title}: ${k.content ?? ""}`).join("\n");
  const systemInstruction = [
    "BUSINESS OWNER INSTRUCTIONS:",
    prompt?.system_prompt ?? "Wewe ni msaidizi wa mauzo wa biashara hii kwenye WhatsApp.",
    `Personality: ${prompt?.personality ?? "Friendly"}. Response length: ${prompt?.response_length ?? "SHORT"}.`,
    "",
    `PLAN CAPABILITIES: orders=${plan.orders}, bookings=${plan.bookings}, branches=${plan.branches}. For unsupported actions handoff to the owner; never claim completion.`,
    "BUSINESS PROFILE",
    `Name: ${businessName}`,
    settings?.description ? `About: ${settings.description}` : "",
    settings?.location ? `Location: ${settings.location}` : "",
    settings?.opening_hours ? `Hours: ${settings.opening_hours}` : "",
    settings?.delivery_info ? `Delivery: ${settings.delivery_info}` : "",
    settings?.payment_methods ? `Payment methods: ${settings.payment_methods}` : "",
    business.contact_phone ? `Phone: ${business.contact_phone}` : "",
    "",
    "KNOWLEDGE",
    knowledge || "none",
    "",
    `CUSTOMER: ${input.customerName ?? "unknown name"} (${input.customerPhone})`,
    `CURRENT CART: ${cart.length ? cart.map((i) => `${i.product_id} | ${i.name} | qty=${i.quantity} | ${i.unit_price}`).join("; ") : "empty"}`,
    `RECENTLY SHOWN PRODUCTS (1 = first): ${recentShown.length ? recentShown.map((p, i) => `${i + 1}. ${p.id} | ${p.name}`).join("; ") : "none"}`,
  ].filter(Boolean).join("\n");

  const history = historyRows
    .filter((r) => r.content)
    .map((r) => ({ senderType: r.sender_type as "CUSTOMER" | "AI" | "HUMAN", content: r.content as string }));

  const result = await generateSalesReply({ systemInstruction, history, message: input.customerMessage, executeTool });
  if (!result.ok) return result;
  return { ...result, media, receipt, shownProductIds: [...shown.keys()], handoff, shown: [...shown.values()] };
}
