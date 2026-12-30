-- Run after schema.sql; includes the required commerce foundation.
-- Run AFTER schema.sql (Supabase SQL Editor -> Run). Safe to re-run.

-- 1. Subscription columns on businesses
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS plan_id text NOT NULL DEFAULT 'FREE_TRIAL';
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS plan_started_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS ai_replies_used integer NOT NULL DEFAULT 0;

-- Business owners must not edit their own plan/quota (only service role / super admin)
CREATE OR REPLACE FUNCTION public.protect_business_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NOT public.is_super_admin() THEN
    NEW.plan_id := OLD.plan_id;
    NEW.plan_started_at := OLD.plan_started_at;
    NEW.plan_expires_at := OLD.plan_expires_at;
    NEW.ai_replies_used := OLD.ai_replies_used;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_protect_business_plan ON public.businesses;
CREATE TRIGGER trg_protect_business_plan BEFORE UPDATE ON public.businesses
FOR EACH ROW EXECUTE FUNCTION public.protect_business_plan();

-- 2. WhatsApp carts (one per customer per business)
CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, contact_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts TO authenticated;
GRANT ALL ON public.carts TO service_role;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS carts_all ON public.carts;
CREATE POLICY carts_all ON public.carts FOR ALL TO authenticated
USING (can_access_business(business_id)) WITH CHECK (can_access_business(business_id));


ALTER TABLE public.businesses
 ADD COLUMN IF NOT EXISTS zetiora_seller_id uuid,
 ADD COLUMN IF NOT EXISTS zetiora_store_slug text,
 ADD COLUMN IF NOT EXISTS zetiora_orders_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS zetiora_last_sync_at timestamptz,
 ADD COLUMN IF NOT EXISTS marketplace_addon boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'MONTHLY',
 ADD COLUMN IF NOT EXISTS pending_plan_id text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_zetiora_seller_id ON public.businesses(zetiora_seller_id) WHERE zetiora_seller_id IS NOT NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS external_id text;
DROP INDEX IF EXISTS public.idx_products_business_external_id;
CREATE UNIQUE INDEX idx_products_business_external_id ON public.products(business_id, external_id);
ALTER TABLE public.orders
 ADD COLUMN IF NOT EXISTS zetiora_order_id text,
 ADD COLUMN IF NOT EXISTS zetiora_payment_url text,
 ADD COLUMN IF NOT EXISTS zetiora_sync_payload jsonb,
 ADD COLUMN IF NOT EXISTS zetiora_sync_state text,
 ADD COLUMN IF NOT EXISTS zetiora_sync_error text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_zetiora_order_id ON public.orders(zetiora_order_id);

CREATE OR REPLACE FUNCTION public.protect_business_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role()='authenticated' AND NOT public.is_super_admin() THEN
  NEW.plan_id:=OLD.plan_id; NEW.plan_started_at:=OLD.plan_started_at; NEW.plan_expires_at:=OLD.plan_expires_at;
  NEW.ai_replies_used:=OLD.ai_replies_used; NEW.marketplace_addon:=OLD.marketplace_addon;
  NEW.billing_cycle:=OLD.billing_cycle; NEW.pending_plan_id:=OLD.pending_plan_id;
  NEW.zetiora_seller_id:=OLD.zetiora_seller_id; NEW.zetiora_store_slug:=OLD.zetiora_store_slug;
 END IF;
 RETURN NEW;
END $$;

-- Enforce capacity at the data boundary, including API sync and hidden search results.
-- SECURITY DEFINER: staff cannot read the plan row for update, so without it their limit fell back to the trial's.
CREATE OR REPLACE FUNCTION public.enforce_shop_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text; n integer; lim integer; owner uuid;
BEGIN
 SELECT plan_id,owner_id INTO p,owner FROM public.businesses WHERE id=NEW.business_id FOR UPDATE;
 IF TG_TABLE_NAME='products' THEN
  lim:=CASE p WHEN 'STARTER' THEN 15 WHEN 'GROWTH' THEN 50 WHEN 'BUSINESS' THEN 200 ELSE 5 END;
  IF TG_OP='UPDATE' AND NEW.business_id=OLD.business_id THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM products WHERE business_id=NEW.business_id AND external_id=NEW.external_id AND NEW.external_id IS NOT NULL) THEN RETURN NEW; END IF;
  SELECT count(*) INTO n FROM products WHERE business_id=NEW.business_id;
 ELSIF TG_TABLE_NAME='whatsapp_accounts' THEN
  lim:=CASE p WHEN 'BUSINESS' THEN 2 ELSE 1 END;
  SELECT count(*) INTO n FROM whatsapp_accounts WHERE business_id=NEW.business_id;
 ELSE
  IF NEW.user_id=owner THEN RETURN NEW; END IF;
  lim:=CASE p WHEN 'BUSINESS' THEN 3 ELSE 0 END;
  SELECT count(*) INTO n FROM business_members WHERE business_id=NEW.business_id AND user_id<>owner;
 END IF;
 IF n>=lim THEN RAISE EXCEPTION 'Kikomo cha kifurushi kimefikiwa (%)',lim; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS shop_product_capacity ON products;
CREATE TRIGGER shop_product_capacity BEFORE INSERT OR UPDATE ON products FOR EACH ROW EXECUTE FUNCTION enforce_shop_capacity();
DROP TRIGGER IF EXISTS shop_whatsapp_capacity ON whatsapp_accounts;
CREATE TRIGGER shop_whatsapp_capacity BEFORE INSERT ON whatsapp_accounts FOR EACH ROW EXECUTE FUNCTION enforce_shop_capacity();
DROP TRIGGER IF EXISTS shop_staff_capacity ON business_members;
CREATE TRIGGER shop_staff_capacity BEFORE INSERT ON business_members FOR EACH ROW EXECUTE FUNCTION enforce_shop_capacity();

CREATE TABLE IF NOT EXISTS public.bookings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses(id),
 contact_id uuid NOT NULL REFERENCES contacts(id), conversation_id uuid NOT NULL REFERENCES conversations(id),
 service text NOT NULL, starts_at timestamptz NOT NULL, notes text, status text NOT NULL DEFAULT 'PENDING',
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(conversation_id,service,starts_at)
);
CREATE INDEX IF NOT EXISTS bookings_business_time ON bookings(business_id,starts_at);
CREATE INDEX IF NOT EXISTS bookings_contact ON bookings(contact_id);
GRANT SELECT,INSERT,UPDATE,DELETE ON bookings TO authenticated;
GRANT ALL ON bookings TO service_role;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bookings_member ON bookings;
CREATE POLICY bookings_member ON bookings FOR ALL TO authenticated USING(can_access_business(business_id)) WITH CHECK(can_access_business(business_id));

CREATE TABLE IF NOT EXISTS public.shop_branches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES businesses(id),
 name text NOT NULL, location text NOT NULL, price_notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_branches_business ON shop_branches(business_id);
GRANT SELECT,INSERT,UPDATE,DELETE ON shop_branches TO authenticated;
GRANT ALL ON shop_branches TO service_role;
ALTER TABLE shop_branches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shop_branches_member ON shop_branches;
CREATE POLICY shop_branches_member ON shop_branches FOR ALL TO authenticated USING(can_access_business(business_id)) WITH CHECK(can_access_business(business_id));

CREATE TABLE IF NOT EXISTS public.zetiora_events (
 event_key text PRIMARY KEY, business_id uuid NOT NULL REFERENCES businesses(id), order_id uuid NOT NULL REFERENCES orders(id),
 status text NOT NULL, message text NOT NULL, state text NOT NULL DEFAULT 'PENDING', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS zetiora_events_business ON zetiora_events(business_id);
CREATE INDEX IF NOT EXISTS zetiora_events_order ON zetiora_events(order_id);
GRANT ALL ON zetiora_events TO service_role;
ALTER TABLE zetiora_events ENABLE ROW LEVEL SECURITY;

-- Atomic order + order items + cart clearing. A retry of the same inbound message returns the same order.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_message_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS shop_order_source ON orders(conversation_id,source_message_id);
CREATE OR REPLACE FUNCTION public.place_shop_order(b uuid,c uuid,v uuid,source_id uuid,address text,payment text,order_notes text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE existing orders; ord orders; basket carts; entry jsonb; prod products; qty integer; items jsonb:='[]'; sum_total numeric:=0; p text; linked boolean;
BEGIN
 SELECT * INTO existing FROM orders WHERE conversation_id=v AND source_message_id=source_id;
 IF FOUND THEN RETURN jsonb_build_object('id',existing.id,'order_number',existing.order_number,'total',existing.total,'currency',existing.currency); END IF;
 SELECT plan_id,(zetiora_seller_id IS NOT NULL AND marketplace_addon AND zetiora_orders_enabled) INTO p,linked FROM businesses WHERE id=b FOR UPDATE;
 IF p='STARTER' THEN RAISE EXCEPTION 'Oda kamili zinahitaji Growth au Business'; END IF;
 IF NOT EXISTS(SELECT 1 FROM conversations WHERE id=v AND business_id=b AND contact_id=c) THEN RAISE EXCEPTION 'Invalid conversation'; END IF;
 SELECT * INTO basket FROM carts WHERE business_id=b AND contact_id=c FOR UPDATE;
 IF basket.id IS NULL OR jsonb_array_length(basket.items)=0 THEN RAISE EXCEPTION 'Kikapu hakina bidhaa'; END IF;
 IF length(trim(address))=0 THEN RAISE EXCEPTION 'Mahali pa delivery panahitajika'; END IF;
 FOR entry IN SELECT * FROM jsonb_array_elements(basket.items) LOOP
  SELECT * INTO prod FROM products WHERE id=(entry->>'product_id')::uuid AND business_id=b FOR UPDATE;
  qty:=(entry->>'quantity')::integer;
  IF prod.id IS NULL OR qty<1 OR prod.availability='OUT_OF_STOCK' OR (prod.stock>0 AND qty>prod.stock) THEN RAISE EXCEPTION 'Bidhaa haipatikani au stock haitoshi'; END IF;
  IF linked AND prod.external_id IS NULL THEN RAISE EXCEPTION 'Kikapu kina bidhaa isiyounganishwa Marketplace'; END IF;
  sum_total:=sum_total+prod.price*qty;
  items:=items||jsonb_build_array(jsonb_build_object('product_id',prod.id,'name',prod.name,'quantity',qty,'unit_price',prod.price,'image_url',prod.image_url));
 END LOOP;
 INSERT INTO orders(business_id,contact_id,conversation_id,source_message_id,order_number,total,currency,delivery_address,payment_method,notes)
 VALUES(b,c,v,source_id,'ORD-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),sum_total,'TZS',address,payment,order_notes) RETURNING * INTO ord;
 FOR entry IN SELECT * FROM jsonb_array_elements(items) LOOP
  INSERT INTO order_items(business_id,order_id,product_id,product_name,quantity,unit_price,subtotal)
  VALUES(b,ord.id,(entry->>'product_id')::uuid,entry->>'name',(entry->>'quantity')::integer,(entry->>'unit_price')::numeric,(entry->>'quantity')::integer*(entry->>'unit_price')::numeric);
 END LOOP;
 UPDATE carts SET items='[]',updated_at=now() WHERE id=basket.id;
 RETURN jsonb_build_object('id',ord.id,'order_number',ord.order_number,'total',sum_total,'currency','TZS','items',items);
END $$;
REVOKE ALL ON FUNCTION place_shop_order(uuid,uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION place_shop_order(uuid,uuid,uuid,uuid,text,text,text) TO service_role;

-- Apply verified payment only from a privileged server. No owner-controlled paid activation.
CREATE OR REPLACE FUNCTION public.activate_shop_subscription(b uuid,p text,annual boolean,addon boolean)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF p NOT IN ('STARTER','GROWTH','BUSINESS') THEN RAISE EXCEPTION 'Invalid plan'; END IF;
 UPDATE businesses SET plan_id=p,plan_started_at=now(),plan_expires_at=now()+CASE WHEN annual THEN interval '1 year' ELSE interval '1 month' END,
 billing_cycle=CASE WHEN annual THEN 'ANNUAL' ELSE 'MONTHLY' END,marketplace_addon=addon,pending_plan_id=NULL,ai_replies_used=0 WHERE id=b;
END $$;
REVOKE ALL ON FUNCTION activate_shop_subscription(uuid,text,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION activate_shop_subscription(uuid,text,boolean,boolean) TO service_role;

-- Weekly shop report (Growth and Business). Runs as the signed-in member, so row-level security applies.
CREATE OR REPLACE FUNCTION public.shop_weekly_report(b uuid,since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT jsonb_build_object(
  'orders',(SELECT count(*) FROM orders WHERE business_id=b AND created_at>=since AND status<>'CANCELLED'),
  'revenue',(SELECT coalesce(sum(total),0) FROM orders WHERE business_id=b AND created_at>=since AND status<>'CANCELLED'),
  'customers',(SELECT count(*) FROM contacts WHERE business_id=b AND last_interaction_at>=since),
  'bookings',(SELECT count(*) FROM bookings WHERE business_id=b AND created_at>=since));
$$;
REVOKE ALL ON FUNCTION shop_weekly_report(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION shop_weekly_report(uuid,timestamptz) TO authenticated,service_role;
