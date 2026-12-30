import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { getPlan } from "@/lib/plans";

/** The business's current plan, for showing or hiding plan features. The database enforces the limits. */
export function useBusinessPlan(businessId: string | undefined) {
  const query = useQuery({
    queryKey: ["business-plan", businessId],
    enabled: Boolean(businessId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("plan_id, marketplace_addon")
        .eq("id", businessId!)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
  return { plan: getPlan(query.data?.plan_id), isLoading: query.isLoading };
}
