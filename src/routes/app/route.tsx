import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  Bot,
  Inbox,
  LayoutDashboard,
  MessageCircle,
  Package,
  Settings,
  ShoppingCart,
  Users,
  BarChart3,
  CalendarClock,
  Store,
  UserCog,
} from "lucide-react";
import { useEffect } from "react";

import { DashboardShell, type NavItem } from "@/components/layout/DashboardShell";
import { LoadingState } from "@/components/common/states";
import { BusinessOnboarding } from "@/components/Onboarding";
import { ZetioraLink } from "@/components/ZetioraLink";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/app")({
  validateSearch: (s: Record<string, unknown>): {zetiora_seller_id?: string; expires?: string; signature?: string} => ({
    ...(typeof s["zetiora_seller_id"] === "string" ? {zetiora_seller_id:s["zetiora_seller_id"]} : {}),
    ...(typeof s["expires"] === "string" || typeof s["expires"] === "number" ? {expires:String(s["expires"])} : {}),
    ...(typeof s["signature"] === "string" ? {signature:s["signature"]} : {}),
  }),
  component: BusinessLayout,
});

const items: NavItem[] = [
  { to: "/app", label: "Overview", icon: LayoutDashboard },
  { to: "/app/inbox", label: "Inbox", icon: Inbox },
  { to: "/app/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { to: "/app/products", label: "Products", icon: Package },
  { to: "/app/knowledge", label: "Knowledge Base", icon: BookOpen },
  { to: "/app/ai", label: "AI & Prompts", icon: Bot },
  { to: "/app/customers", label: "Customers", icon: Users },
  { to: "/app/orders", label: "Orders", icon: ShoppingCart },
  { to: "/app/bookings", label: "Bookings", icon: CalendarClock },
  { to: "/app/branches", label: "Branches", icon: Store },
  { to: "/app/staff", label: "Staff", icon: UserCog },
  { to: "/app/usage", label: "Usage", icon: BarChart3 },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

function BusinessLayout() {
  const { session, loading, business } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();

  useEffect(() => {
    if (!loading && !session) void navigate({ to: "/auth", search });
  }, [loading, session, navigate]);

  if (loading || !session) return <LoadingState label="Checking your session…" />;

  if (!business) return <BusinessOnboarding />;

  return (
    <DashboardShell
      items={items}
      brand="WhatsApp AI Assistant"
      subtitle={business?.name ?? "No business yet"}
    >
      <ZetioraLink businessId={business.id} {...(search.zetiora_seller_id ? {sellerId:search.zetiora_seller_id} : {})} {...(search.expires ? {expires:search.expires} : {})} {...(search.signature ? {signature:search.signature} : {})} />
      <Outlet />
    </DashboardShell>
  );
}
