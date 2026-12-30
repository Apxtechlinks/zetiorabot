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
