import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { linkZetioraStore } from "@/lib/zetiora.functions";
export function ZetioraLink({businessId,sellerId,expires,signature}:{businessId:string;sellerId?:string;expires?:string;signature?:string}) {
 const link=useServerFn(linkZetioraStore);
 const mutation=useMutation({mutationFn:link,onSuccess:()=>toast.success("Duka la Zetiora limeunganishwa."),onError:(e:Error)=>toast.error(e.message)});
 useEffect(()=>{if(sellerId&&expires&&signature)mutation.mutate({data:{businessId,sellerId,expires:Number(expires),signature}});},[businessId,sellerId,expires,signature]);
 if(!sellerId)return null;
 return <div className="mb-4 rounded-xl border border-border bg-card p-4 text-sm text-foreground">{!expires||!signature?"Seller ID pekee haitoshi kuunganisha duka. Tumia link iliyothibitishwa kutoka Zetiora au Business ID kwenye Settings.":mutation.isPending?"Duka linaunganishwa…":mutation.isSuccess?"Duka la Zetiora limeunganishwa.":mutation.error?.message??"Duka linasubiri uthibitisho."}</div>;
}
