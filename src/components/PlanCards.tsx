import { Check } from "lucide-react";
import { useState } from "react";
import { formatTzs, PLANS, subscriptionPrice } from "@/lib/plans";
import { cn } from "@/lib/utils";
export function PlanCards({ currentId, onPick }: { currentId?: string | null; onPick?: (id: string, annual: boolean, marketplace: boolean) => void }) {
  const [annual, setAnnual] = useState(false);
  const [marketplace, setMarketplace] = useState(false);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-center gap-4">
      <div className="inline-flex rounded-full border border-border p-1" role="group" aria-label="Muda wa kifurushi">
        {[false, true].map(a => <button type="button" key={String(a)} aria-pressed={a === annual} onClick={() => setAnnual(a)} className={cn("rounded-full px-5 py-2 text-sm font-medium", a === annual ? "bg-gold text-gold-foreground" : "text-foreground")}>{a ? "Mwaka" : "Mwezi"}</button>)}
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={marketplace} onChange={e => setMarketplace(e.target.checked)} />Marketplace + TZS 20,000 / mwezi</label>
    </div>
    <p className="text-center text-sm text-muted-foreground">Kulipa mwaka: lipa miezi 10, pata 12. Panda wakati wowote; kushuka ni mwezi unaofuata.</p>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PLANS.map(p => <div key={p.id} className={cn("flex flex-col rounded-2xl border bg-card p-5 shadow-sm", p.id === currentId ? "border-gold ring-2 ring-gold" : "border-border")}>
        <h3 className="font-semibold uppercase tracking-wide text-foreground">{p.name}</h3>
        {p.id === currentId && <span className="mt-2 text-sm font-semibold text-gold">Kifurushi chako</span>}
        <p className="mt-3 text-2xl font-bold text-foreground">{p.price === 0 ? "BURE" : formatTzs(subscriptionPrice(p.id, annual, marketplace))}</p>
        <p className="text-sm text-muted-foreground">{p.price === 0 ? "Siku 3" : annual ? "Mwaka 1" : "Mwezi 1"}</p>
        <ul className="mt-4 space-y-2 text-sm text-foreground">
          {[`WhatsApp ${p.maxWhatsapp}`, `Bidhaa ${p.maxProducts}`, ...p.features, ...(p.maxAiReplies === null ? ["Majibu ya AI hayahesabiwi"] : []), ...(marketplace ? ["Marketplace: catalog 1, oda sehemu 1"] : [])].map(f => <li key={f} className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-gold" aria-hidden />{f}</li>)}
        </ul>
        {p.price === 0 && marketplace && <p className="mt-3 text-xs text-muted-foreground">Majaribio ni bure; Marketplace hulipiwa TZS 20,000 / mwezi tofauti.</p>}
        {onPick && p.price > 0 && <button type="button" onClick={() => onPick(p.id, annual, marketplace)} className="mt-5 rounded-full bg-gold px-4 py-2 text-sm font-semibold text-gold-foreground">{p.id === currentId ? "Renew / Badili" : "Chagua"}</button>}
      </div>)}
    </div>
    <p className="text-center text-sm text-muted-foreground">Marketplace: bidhaa kwenye WhatsApp + zetiora.co.tz, catalog moja na oda zinaingia sehemu moja.</p>
  </div>;
}
