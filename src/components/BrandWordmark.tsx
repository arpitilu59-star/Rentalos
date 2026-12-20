export function BrandWordmark({role}:{role?:string}) {
  return (
    <span className="inline-flex shrink-0 items-center align-middle" role="img" aria-label={role ? "RentalOS "+role : "RentalOS"}>
      <img src="/brand/mark.webp" alt="" width="36" height="36" className="size-9 rounded-lg object-contain" />
      <span aria-hidden="true" className="-ml-0.5 text-[1.6rem] font-bold leading-none tracking-[-0.055em] text-primary">entalos</span>
      {role && <span aria-hidden="true" className="ml-2 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-foreground">{role}</span>}
    </span>
  );
}
