import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@qrew/ui';

const KANBAN_MIME = 'application/x-qrew-kanban';

const RAIL_DOT: Record<string, string> = {
  info: 'bg-info',
  purple: 'bg-purple',
  success: 'bg-success',
  danger: 'bg-danger',
  muted: 'bg-fg-muted',
};

const RAIL_BORDER: Record<string, string> = {
  info: 'border-l-info',
  purple: 'border-l-purple',
  success: 'border-l-success',
  danger: 'border-l-danger',
  muted: 'border-l-fg-muted',
};

export type KanbanColumn<T> = {
  key: string;
  name: string;
  rail: string;
  items: T[];
};

export type KanbanBoardProps<T> = {
  columns: KanbanColumn<T>[];
  getItemId: (item: T) => string;
  renderCard: (item: T, column: KanbanColumn<T>) => ReactNode;
  onMove: (item: T, toKey: string) => void;
  onActivate: (item: T) => void;
  loading?: boolean;
  empty?: ReactNode;
  'aria-label'?: string;
};

type DragPayload = {
  id: string;
  fromKey: string;
};

function readPayload(event: DragEvent): DragPayload | null {
  const transfer = event.dataTransfer;
  if (!transfer) {
    return null;
  }
  const raw = transfer.getData(KANBAN_MIME) || transfer.getData('text/plain');
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as DragPayload;
    if (typeof parsed.id === 'string' && typeof parsed.fromKey === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function KanbanBoard<T>({
  columns,
  getItemId,
  renderCard,
  onMove,
  onActivate,
  loading = false,
  empty,
  'aria-label': ariaLabel = 'Pipeline board',
}: KanbanBoardProps<T>) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const suppressClickRef = useRef(false);
  const draggingIdRef = useRef<string | null>(null);
  const fromKeyRef = useRef<string | null>(null);

  function startDrag(item: T, fromKey: string, event: DragEvent<HTMLElement>) {
    const id = getItemId(item);
    const payload = JSON.stringify({ id, fromKey } satisfies DragPayload);
    event.dataTransfer.setData(KANBAN_MIME, payload);
    event.dataTransfer.setData('text/plain', payload);
    event.dataTransfer.effectAllowed = 'move';
    draggingIdRef.current = id;
    fromKeyRef.current = fromKey;
    suppressClickRef.current = true;
    setDraggingId(id);
  }

  function clearDrag() {
    draggingIdRef.current = null;
    fromKeyRef.current = null;
    setDraggingId(null);
    setOverKey(null);
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 200);
  }

  function handleDrop(toKey: string, event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const payload = readPayload(event) ??
      (draggingIdRef.current && fromKeyRef.current
        ? { id: draggingIdRef.current, fromKey: fromKeyRef.current }
        : null);
    const fromKey = payload?.fromKey;
    const id = payload?.id;
    clearDrag();
    if (!id || !fromKey || fromKey === toKey) {
      return;
    }
    const item = columns.flatMap((column) => column.items).find((row) => getItemId(row) === id);
    if (!item) {
      return;
    }
    onMove(item, toKey);
  }

  function activate(item: T) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onActivate(item);
  }

  function onCardKeyDown(item: T, event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onActivate(item);
    }
  }

  if (loading) {
    return (
      <div className="mt-4 flex gap-3 overflow-x-auto pb-4" aria-busy="true" aria-label={ariaLabel}>
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="w-64 shrink-0">
            <div className="mb-2 h-3 w-28 animate-pulse rounded-full bg-muted" />
            <div className="flex flex-col gap-2">
              <div className="h-20 animate-pulse rounded-[16px] border border-border bg-surface" />
              <div className="h-20 animate-pulse rounded-[16px] border border-border bg-surface" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const totalItems = columns.reduce((sum, column) => sum + column.items.length, 0);

  return (
    <div>
      {totalItems === 0 ? empty : null}
      <div className="mt-4 flex gap-3 overflow-x-auto pb-4" aria-label={ariaLabel}>
        {columns.map((column) => {
          const isOver = overKey === column.key;
          return (
            <div key={column.key} className="flex w-64 shrink-0 flex-col" data-column-key={column.key}>
              <div className="mb-2 flex items-center gap-2">
                <span className={cn('h-2 w-2 rounded-full', RAIL_DOT[column.rail] ?? 'bg-info')} />
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-fg-secondary">
                  {column.name}
                </p>
                <span className="text-[12px] text-fg-muted">{column.items.length}</span>
              </div>
              <div
                data-drop-column={column.key}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOverKey(column.key);
                }}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setOverKey(column.key);
                }}
                onDragLeave={(event) => {
                  const next = event.relatedTarget;
                  if (next instanceof Node && event.currentTarget.contains(next)) {
                    return;
                  }
                  setOverKey((current) => (current === column.key ? null : current));
                }}
                onDrop={(event) => handleDrop(column.key, event)}
                className={cn(
                  'flex min-h-32 flex-col gap-2 rounded-[16px] border border-transparent p-1 transition-colors duration-150',
                  isOver ? 'border-border bg-brand-soft' : 'bg-transparent',
                )}
              >
                {column.items.map((item) => {
                  const id = getItemId(item);
                  const dragging = draggingId === id;
                  return (
                    <article
                      key={id}
                      draggable
                      tabIndex={0}
                      data-card-id={id}
                      aria-grabbed={dragging}
                      onDragStart={(event) => startDrag(item, column.key, event)}
                      onDragEnd={clearDrag}
                      onClick={() => activate(item)}
                      onKeyDown={(event) => onCardKeyDown(item, event)}
                      className={cn(
                        'cursor-grab select-none rounded-[16px] border border-border border-l-4 bg-surface p-3 shadow-[var(--shadow)] active:cursor-grabbing',
                        RAIL_BORDER[column.rail] ?? 'border-l-info',
                        dragging ? 'opacity-50' : 'opacity-100',
                        draggingId ? 'pointer-events-none' : null,
                      )}
                    >
                      {renderCard(item, column)}
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
