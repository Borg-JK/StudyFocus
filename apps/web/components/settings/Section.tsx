export function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="card scroll-mt-24 p-5 sm:p-6">
      <h2 className="font-display text-[24px] font-bold leading-tight">{title}</h2>
      {description ? <p className="mt-1 text-ink-2">{description}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}
