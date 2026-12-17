import type { ReactNode } from 'react';

export function SettingsSection({
  title,
  helper,
  trailing,
  children,
}: {
  title: string;
  helper?: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group mt-4 rounded-[16px] border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold text-fg">{title}</h2>
          {helper ? <p className="mt-1 text-[13px] text-fg-secondary">{helper}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {trailing}
          <span
            className="mt-0.5 inline-block h-2 w-2 rotate-45 border-b-2 border-r-2 border-fg-muted transition-transform group-open:-rotate-[135deg] group-open:translate-y-0.5"
            aria-hidden
          />
        </div>
      </summary>
      <div className="border-t border-border px-5 py-4">{children}</div>
    </details>
  );
}
