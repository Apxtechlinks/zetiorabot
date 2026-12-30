import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common/states";
import { UpgradeNotice } from "@/components/common/UpgradeNotice";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessPlan } from "@/hooks/usePlan";
import { formatDate, label } from "@/lib/domain";
import { pageHead } from "@/lib/seo";
import { BOOKING_STATUSES, bookingsService, type BookingStatus } from "@/services/db";

export const Route = createFileRoute("/app/bookings")({
  head: pageHead(
    "Bookings | Zetiora AI",
    "See the service bookings your assistant took on WhatsApp and confirm or cancel them.",
  ),
  component: BookingsPage,
});

function BookingsPage() {
  const { business } = useAuth();
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const { plan, isLoading: planLoading } = useBusinessPlan(businessId);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["bookings", businessId],
    queryFn: () => bookingsService.list(businessId!),
    enabled: Boolean(businessId) && plan.bookings,
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: BookingStatus }) =>
      bookingsService.updateStatus(id, status),
    onSuccess: async () => {
      toast.success("Booking updated");
      await queryClient.invalidateQueries({ queryKey: ["bookings", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["weekly-report", businessId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = data ?? [];

  return (
    <div>
      <PageHeader
        title="Bookings"
        description="Service bookings taken on WhatsApp. A booking stays pending until you confirm it."
      />
      {planLoading || isLoading ? (
        <LoadingState />
      ) : !plan.bookings ? (
        <UpgradeNotice
          title="Bookings are part of Growth and Business"
          description="On those plans the assistant takes service bookings from customers and lists them here."
        />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No bookings yet"
          description="Bookings appear here when a customer asks the assistant to reserve a service."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((booking) => (
            <Card key={booking.id}>
              <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{booking.service}</p>
                  <p className="text-sm text-foreground">{formatDate(booking.starts_at)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {booking.contacts?.name ?? booking.contacts?.phone ?? "Unknown customer"}
                    {booking.contacts?.name ? ` · ${booking.contacts.phone}` : ""}
                  </p>
                  {booking.notes ? (
                    <p className="mt-1 text-xs text-muted-foreground">Notes: {booking.notes}</p>
                  ) : null}
                </div>
                <Select
                  value={booking.status}
                  onValueChange={(v) => setStatus.mutate({ id: booking.id, status: v as BookingStatus })}
                >
                  <SelectTrigger className="w-[140px]" aria-label="Booking status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BOOKING_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {label(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
