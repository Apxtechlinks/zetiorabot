import { Link } from "@tanstack/react-router";

import { EmptyState } from "@/components/common/states";

export function UpgradeNotice({ title, description }: { title: string; description: string }) {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <Link to="/app/usage" className="text-sm font-medium text-primary underline underline-offset-4">
          See plans
        </Link>
      }
    />
  );
}
