import { createFileRoute } from "@tanstack/react-router";
import { TenantShell } from "@/components/TenantShell";
import { TenantIdentity } from "@/components/TenantIdentity";
import { FileText } from "lucide-react";

export const Route = createFileRoute("/tenant/$tenantId/documents")({ component: Page });

function Page() {
  return (
    <TenantShell>
      <div className="flex items-center gap-2 mb-4"><FileText className="size-5" /><h1 className="text-2xl font-semibold tracking-tight">Documents</h1></div>
      <TenantIdentity />
    </TenantShell>
  );
}
