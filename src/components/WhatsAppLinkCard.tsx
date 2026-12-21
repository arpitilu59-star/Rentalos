import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, MessageCircle, RefreshCw } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getMyWhatsAppLink, unlinkWhatsApp } from "@/lib/whatsapp.link.functions";
import { Button } from "@/components/ui/button";

type Role = "tenant" | "landlord";

export function WhatsAppLinkCard({ role }: { role: Role }) {
  const { user } = useAuth();
  const status = useServerFn(getMyWhatsAppLink);
  const disconnect = useServerFn(unlinkWhatsApp);
  const q = useQuery({
    queryKey: ["whatsapp-link", user?.id],
    queryFn: () => status(),
    enabled: !!user,
    refetchOnWindowFocus: "always",
    retry: 1,
  });
  const remove = useMutation({
    mutationFn: () => disconnect(),
    onSuccess: () => q.refetch(),
  });
  if (!user) return null;
  const link = q.data?.link;
  const linked = link?.verified && q.data?.activeRoles.includes(role);
  const active = linked && !!link?.chat_started_at;
  const app = role === "landlord" ? "RentalOS Partner" : "RentalOS";
  const other = role === "landlord" ? "Tenant" : "Partner";
  const command = !active
    ? "START"
    : link?.chat_role === role
      ? ""
      : role === "landlord"
        ? "Partner"
        : "Tenant";
  const chatUrl = q.data?.chatUrl;
  const download = "/downloads/" + role + ".apk";
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" aria-label="WhatsApp">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <MessageCircle className="size-5" aria-hidden /> WhatsApp
        </h2>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={q.isFetching || remove.isPending}
          onClick={() => void q.refetch()}
        >
          <RefreshCw className={q.isFetching ? "animate-spin" : ""} aria-hidden />
          Check status
        </Button>
      </div>
      {q.isPending ? (
        <p role="status">Checking your connection…</p>
      ) : q.isError ? (
        <div role="alert">
          Could not check your connection.{" "}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => window.location.reload()}
          >
            Refresh this page
          </button>
        </div>
      ) : (
        <>
          {link?.verified && (
            <p role="status">Verified WhatsApp number ending in {link.phone_e164.slice(-4)}</p>
          )}
          {!linked ? (
            <>
              <ol className="list-decimal space-y-2 pl-5 leading-relaxed">
                <li>
                  Sign in to <strong>{app}</strong> on Android. Open{" "}
                  <strong>{role === "tenant" ? "Profile → WhatsApp" : "Settings → Profile → WhatsApp"}</strong>.
                </li>
                <li>
                  Enter {link?.verified ? "the verified number above" : "your own WhatsApp number"}{" "}
                  and tap <strong>Connect WhatsApp</strong>.
                </li>
                <li>
                  Send the prepared message from that same number. Check the account in the reply
                  and send <strong>START</strong> within 10 minutes.
                </li>
              </ol>
              <p className="text-muted-foreground">
                Use your personal number, not the RentalOS business number. Never forward a
                connection message.
              </p>
              <Button asChild className="min-h-11">
                <a href={download} download type="application/vnd.android.package-archive">
                  <Download aria-hidden />
                  Download {app}
                </a>
              </Button>
            </>
          ) : (
            <>
              <p role="status">
                {active && !command
                  ? "Chat is active for " + app + "."
                  : active
                    ? "Chat is in " + other + " mode. Send " + command + " to switch."
                    : "Send START to begin or resume chat."}
              </p>
              {chatUrl && (
                <Button asChild className="min-h-11">
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href={chatUrl + (command ? "?text=" + command : "")}
                  >
                    <MessageCircle aria-hidden />
                    Open RentalOS chat
                  </a>
                </Button>
              )}
              <p className="text-muted-foreground">
                Send STOP to pause chat and alerts. Manage optional notifications in the app.
              </p>
            </>
          )}
          {link?.verified && (
            <div className="border-t pt-2">
              <button
                type="button"
                className="min-h-11 text-destructive"
                disabled={remove.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Disconnect WhatsApp for both roles and cancel all pending chat confirmations?",
                    )
                  )
                    remove.mutate();
                }}
              >
                Disconnect WhatsApp
              </button>
            </div>
          )}
        </>
      )}
      {remove.isError && (
        <p role="alert">Could not disconnect. Check the current status and try again.</p>
      )}
    </section>
  );
}
