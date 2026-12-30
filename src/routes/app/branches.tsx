import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common/states";
import { UpgradeNotice } from "@/components/common/UpgradeNotice";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessPlan } from "@/hooks/usePlan";
import { pageHead } from "@/lib/seo";
import { branchesService, type Branch } from "@/services/db";

export const Route = createFileRoute("/app/branches")({
  head: pageHead(
    "Branches | Zetiora AI",
    "List your branches, their locations and any prices that differ, so the assistant answers correctly.",
  ),
  component: BranchesPage,
});

const EMPTY = { name: "", location: "", price_notes: "" };

function BranchesPage() {
  const { business } = useAuth();
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const { plan, isLoading: planLoading } = useBusinessPlan(businessId);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["branches", businessId],
    queryFn: () => branchesService.list(businessId!),
    enabled: Boolean(businessId) && plan.branches,
  });

  const done = async (message: string) => {
    toast.success(message);
    setForm(EMPTY);
    setEditingId(null);
    await queryClient.invalidateQueries({ queryKey: ["branches", businessId] });
  };

  const save = useMutation({
    mutationFn: () => {
      const input = {
        name: form.name.trim(),
        location: form.location.trim(),
        price_notes: form.price_notes.trim(),
      };
      return editingId
        ? branchesService.update(editingId, input)
        : branchesService.create({ ...input, business_id: businessId! });
    },
    onSuccess: () => done(editingId ? "Branch updated" : "Branch added"),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => branchesService.remove(id),
    onSuccess: () => done("Branch removed"),
    onError: (e: Error) => toast.error(e.message),
  });

  const edit = (branch: Branch) => {
    setEditingId(branch.id);
    setForm({ name: branch.name, location: branch.location, price_notes: branch.price_notes });
  };

  const rows = data ?? [];
  const valid = form.name.trim().length > 0 && form.location.trim().length > 0;

  return (
    <div>
      <PageHeader
        title="Branches"
        description="The assistant uses these when a customer asks where you are or what a branch charges."
      />
      {planLoading || isLoading ? (
        <LoadingState />
      ) : !plan.branches ? (
        <UpgradeNotice
          title="Branches are part of the Business plan"
          description="On Business the assistant knows each branch, its location and any prices that differ."
        />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-5">
          <Card className="max-w-3xl">
            <CardContent className="grid gap-4 py-6 sm:grid-cols-2">
              <div>
                <Label htmlFor="branch-name">Branch name</Label>
                <Input
                  id="branch-name"
                  maxLength={120}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="branch-location">Location</Label>
                <Input
                  id="branch-location"
                  maxLength={200}
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="branch-prices">Prices that differ at this branch</Label>
                <Textarea
                  id="branch-prices"
                  rows={3}
                  maxLength={2000}
                  value={form.price_notes}
                  onChange={(e) => setForm({ ...form, price_notes: e.target.value })}
                />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
                  {editingId ? "Save branch" : "Add branch"}
                </Button>
                {editingId ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditingId(null);
                      setForm(EMPTY);
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {rows.length === 0 ? (
            <EmptyState title="No branches yet" description="Add your first branch above." />
          ) : (
            <div className="space-y-3">
              {rows.map((branch) => (
                <Card key={branch.id}>
                  <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{branch.name}</p>
                      <p className="text-sm text-muted-foreground">{branch.location}</p>
                      {branch.price_notes ? (
                        <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
                          {branch.price_notes}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="outline" onClick={() => edit(branch)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(branch.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
