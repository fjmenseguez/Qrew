export function FieldHelp({ text }: { text: string }) {
  return (
    <span className="group relative ml-1 inline-flex align-middle">
      <button
        type="button"
        tabIndex={0}
        aria-label={text}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-border bg-surface-subtle text-[10px] font-semibold text-fg-secondary transition-colors hover:border-brand hover:text-brand focus:outline-none focus:ring-1 focus:ring-brand"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-1.5 w-56 -translate-x-1/2 rounded-[10px] border border-border bg-surface px-2.5 py-2 text-[11px] font-normal leading-snug text-fg opacity-0 shadow-md transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
