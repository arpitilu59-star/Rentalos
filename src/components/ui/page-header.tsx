/**
 * Shared page-header pattern — title + subtitle + optional right-side
 * action. Every RentalOS Partner/admin page currently hand-rolls this as its
 * own <div><h1>...</h1><p>...</p></div>, each slightly different
 * (different heading sizes, different spacing). This is the one
 * canonical version everything should use instead.
 */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="portal-heading flex items-center justify-between gap-4 flex-wrap mb-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-base text-muted-foreground mt-2 max-w-2xl">{subtitle}</p>}
      </div>
      {action && <div className="max-w-full">{action}</div>}
    </div>
  );
}
