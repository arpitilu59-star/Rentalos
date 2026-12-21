import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Header } from "@/components/rental-life/Hero";
import { Symbols } from "@/components/rental-life/Sections";
import { supabase } from "@/integrations/supabase/client";
import "@/components/rental-life/preview.css";

export function SiteNavbar() {
  const nav = useNavigate();
  const [showLandlordWarn, setShowLandlordWarn] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const warningOrigin = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => setSignedIn(!!session));
    return () => subscription.unsubscribe();
  }, []);
  return (
    <>
      <div className="rental-life sticky top-0 z-30 border-b">
        <Symbols subpage />
        <Header
          subpage
          signedIn={signedIn}
          savedCount={0}
          onlySaved={false}
          onSaved={() => location.assign("/?saved=1#homes")}
          onList={(event) => {
            if (signedIn) return;
            event.preventDefault();
            warningOrigin.current = event.currentTarget.closest("nav")
              ? document.getElementById("menu")
              : event.currentTarget;
            setShowLandlordWarn(true);
          }}
        />
      </div>

      <Dialog open={showLandlordWarn} onOpenChange={setShowLandlordWarn}>
        <DialogContent
          className="w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            warningOrigin.current?.focus();
          }}
        >
          <div>
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-xl bg-destructive/15 text-destructive grid place-items-center shrink-0">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </div>
              <div>
                <DialogTitle className="font-semibold pr-4">Landlord access only</DialogTitle>
                <DialogDescription className="text-sm text-muted-foreground mt-2">
                  This portal is only for verified property owners. Fake property information or
                  misuse may lead to
                  <span className="text-foreground font-medium">
                    {" "}
                    account suspension and applicable legal action
                  </span>{" "}
                  under Indian IT & fraud laws.
                </DialogDescription>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowLandlordWarn(false)}
                className="px-3 py-2 text-sm rounded-lg border border-border"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowLandlordWarn(false);
                  nav({ to: "/landlord/login" });
                }}
                className="px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground font-medium"
              >
                I agree — continue
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
