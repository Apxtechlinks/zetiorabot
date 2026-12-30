import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/zetiora/order-status")({
 server: { handlers: { POST: async ({request}) => {
  const {handleZetiora}=await import("@/lib/zetiora.server");
  return handleZetiora(request,"order-status");
 } } }
});
