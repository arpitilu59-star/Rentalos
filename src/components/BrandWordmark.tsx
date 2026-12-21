export function BrandWordmark({role}:{role?:string}) {
  return (
    <span className="inline-flex shrink-0 items-center align-middle" role="img" aria-label={role ? "RentalOS "+role : "RentalOS"}>
      <img src="/rental-life/r.webp" alt="" width="36" height="36" className="size-9 rounded-sm object-contain" />
      <span aria-hidden="true" className="relative top-[0.2em] -ml-0.5 text-[1.6rem] font-bold leading-none tracking-[-0.055em] text-[#70233b] dark:text-[#ffd3ae]">entalos</span>
      {role && <span aria-hidden="true" className="ml-2 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-foreground">{role}</span>}
    </span>
  );
}
