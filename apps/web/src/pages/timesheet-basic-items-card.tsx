import { FormEvent, useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import { PERMISSIONS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { SettingsSection } from './settings-section.js';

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
    <SettingsSection
      title="Timesheet basic items"
      helper="Standard non-project categories for employees with timesheets.employee_loader (PTO, Holiday, Internal)."
    >
      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {items === null ? (
        <ModuleSkeleton className="mt-4 h-12" />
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
    </SettingsSection>
  );
}
