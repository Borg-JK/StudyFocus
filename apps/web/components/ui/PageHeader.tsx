export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="on-meadow font-display text-[34px] font-bold leading-tight sm:text-[42px]">
          {title}
        </h1>
        {description ? (
          <p className="on-meadow mt-1 max-w-2xl text-[16px] font-medium">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card empty-state px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-sm text-ink-3">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
