import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { ErrorState, LoadingState, PageHeader } from "@/components/common/states";
import { UpgradeNotice } from "@/components/common/UpgradeNotice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessPlan } from "@/hooks/usePlan";
import { pageHead } from "@/lib/seo";
import { addStaff, listStaff, removeStaff, type StaffResult } from "@/lib/staff.functions";

export const Route = createFileRoute("/app/staff")({
  head: pageHead(
    "Staff | Zetiora AI",
    "Give your staff their own sign-in to answer customers and manage orders for your business.",
  ),
  component: StaffPage,
});

function StaffPage() {
  const { business } = useAuth();
  const businessId = business?.id;
  const isOwner = business?.role === "OWNER";
  const queryClient = useQueryClient();
  const { plan, isLoading: planLoading } = useBusinessPlan(businessId);
  const [email, setEmail] = useState("");

  const listFn = useServerFn(listStaff);
  const addFn = useServerFn(addStaff);
  const removeFn = useServerFn(removeStaff);
  const allowed = plan.maxStaff > 0;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["staff", businessId],
    queryFn: () => listFn({ data: { businessId: businessId! } }),
    enabled: Boolean(businessId) && allowed,
  });

  const settle = async (result: StaffResult, success: string) => {
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(success);
    setEmail("");
    await queryClient.invalidateQueries({ queryKey: ["staff", businessId] });
  };

  const add = useMutation({
    mutationFn: () => addFn({ data: { businessId: businessId!, email } }),
    onSuccess: (result) => settle(result, "Staff member added"),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (memberId: string) => removeFn({ data: { businessId: businessId!, memberId } }),
    onSuccess: (result) => settle(result, "Staff member removed"),
    onError: (e: Error) => toast.error(e.message),
  });

  const members = data ?? [];
  const staffCount = members.filter((m) => m.role === "MEMBER").length;
  const full = staffCount >= plan.maxStaff;

  return (
    <div>
      <PageHeader
        title="Staff"
        description="Staff sign in with their own account and work in this business's dashboard."
      />
      {planLoading || isLoading ? (
        <LoadingState />
      ) : !allowed ? (
        <UpgradeNotice
          title="Staff accounts are part of the Business plan"
          description="Business includes 3 staff accounts alongside the owner."
        />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />
      ) : (
        <div className="max-w-3xl space-y-5">
          <p className="text-sm text-muted-foreground">
            {staffCount} of {plan.maxStaff} staff accounts used.
          </p>

          {isOwner ? (
            <Card>
              <CardContent className="space-y-3 py-6">
                <Label htmlFor="staff-email">Staff member's email</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="staff-email"
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <Button
                    className="shrink-0"
                    disabled={full || add.isPending || email.trim().length < 5}
                    onClick={() => add.mutate()}
                  >
                    Add staff
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {full
                    ? "All staff accounts are in use. Remove one to add another."
                    : "They need to register an account with this email first."}
                </p>
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-3">
            {members.map((member) => (
              <Card key={member.id}>
                <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {member.fullName ?? member.email ?? "Unnamed account"}
                    </p>
                    {member.fullName && member.email ? (
                      <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={member.role === "OWNER" ? "default" : "secondary"}>
                      {member.role === "OWNER" ? "Owner" : "Staff"}
                    </Badge>
                    {isOwner && member.role === "MEMBER" ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(member.id)}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
