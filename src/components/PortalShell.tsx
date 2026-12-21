import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BrandWordmark } from "./BrandWordmark";

export function PortalShell({
  role,
  children,
}: {
  role?: "tenant" | "landlord";
  children: ReactNode;
}) {
  const owner = role === "landlord";
  return (
    <main className="min-h-dvh bg-background px-4 py-5 sm:px-8 sm:py-10 grid place-items-center">
      <div className="w-full max-w-5xl grid items-stretch gap-6 md:grid-cols-[1fr_1fr] md:gap-12">
        <div className="relative isolate overflow-hidden rounded-3xl min-h-36 md:min-h-[36rem] bg-[#442b24]">
          <img
            src="/rental-life/home.webp"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 w-full h-full object-cover object-[72%_center] -z-20"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#240e0bf2] via-[#27110c33] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 md:p-9 text-white">
            <p className="text-[11px] tracking-[0.16em] font-bold uppercase text-[#ffdabb] mb-2">
              {owner ? "RentalOS Partner" : "RentalOS"}
            </p>
            <p className="font-[Lora,Georgia,serif] tracking-[-.045em] text-[1.7rem] lg:text-[2.8rem] leading-[1.12] text-balance">
              {owner ? (
                <>
                  Manage your property, <em className="text-[#ffd5b2]">from one place.</em>
                </>
              ) : (
                <>
                  The smarter way to rent, manage <em className="text-[#ffd5b2]">and live.</em>
                </>
              )}
            </p>
          </div>
        </div>
        <section className="w-full max-w-md mx-auto self-center md:py-5">
          <Link to="/" aria-label="RentalOS home" className="inline-flex mb-5">
            <BrandWordmark role={owner ? "Partner" : undefined} />
          </Link>
          {role && (
            <h1 className="mb-5 text-3xl sm:text-4xl">
              {owner ? "Landlord portal" : "Tenant portal"}
            </h1>
          )}
          {children}
        </section>
      </div>
    </main>
  );
}
