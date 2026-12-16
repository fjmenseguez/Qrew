import { FormEvent, useEffect, useState } from 'react';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

export function TimesheetBasicItemsCard() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_UPDATE) ?? false;
  const [items, setItems] = useState<string[] | null>(null);
  const [newItem, setNewItem] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getTimesheetBasicItems()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  async function saveList(next: string[]) {
    setSaving(true);
    setError(null);
    try {
      setItems(await api.saveTimesheetBasicItems(next));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save basic items.');
    } finally {
      setSaving(false);
    }
  }

  function onAdd(event: FormEvent) {
    event.preventDefault();
    const trimmed = newItem.trim();
    if (!trimmed || !items) {
      return;
    }
    if (items.includes(trimmed)) {
      setNewItem('');
      return;
    }
    setNewItem('');
    void saveList([...items, trimmed]);
  }

  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface p-5">
      <h2 className="text-[15px] font-semibold text-fg">Timesheet basic items</h2>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Standard non-project categories available to all employees with the{' '}
        <code className="text-fg">timesheets.employee_loader</code> permission (e.g. PTO, Holiday, Internal).
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {items === null ? (
        <div className="mt-4 h-12 animate-pulse rounded-[10px] bg-muted" />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-[13px] text-fg"
            >
              {item}
              {canManage && items.length > 1 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveList(items.filter((x) => x !== item))}
                  className="text-fg-muted hover:text-danger"
                  aria-label={`Remove ${item}`}
                >
                  ×
                </button>
              ) : null}
            </span>
          ))}
        </div>
      )}

      {canManage ? (
        <form onSubmit={onAdd} className="mt-4 flex flex-wrap gap-2">
          <input
            value={newItem}
            onChange={(event) => setNewItem(event.target.value)}
            placeholder="Add basic item (e.g. Bench, Training)…"
            className="h-9 w-64 rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg"
          />
          <Button type="submit" variant="secondary" disabled={saving || !newItem.trim()}>
            Add item
          </Button>
        </form>
      ) : null}
    </article>
  );
}
