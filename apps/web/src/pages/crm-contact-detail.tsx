import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ContactRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { CrmActivityPanel } from './crm-activity-panel.js';

export function CrmContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<ContactRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      return;
    }
    api
      .getContact(id)
      .then(setContact)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load contact.');
      });
  }, [id]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!contact) {
      return;
    }
    try {
      setContact(await api.updateContact(contact.id, { ...contact }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save.');
    }
  }

  if (!contact && !error) {
    return <div className="h-40 animate-pulse rounded-[16px] border border-border bg-surface" />;
  }
  if (!contact) {
    return <p className="text-[13px] text-danger">{error}</p>;
  }

  return (
    <div>
      <Link to="/crm/contacts" className="text-[13px] text-fg-secondary">
        ← Contacts
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-fg">
            {contact.firstName} {contact.lastName}
          </h1>
          <p className="mt-1 text-[13px] text-fg-secondary">
            <Link to={`/crm/accounts/${contact.accountId}`}>{contact.accountName}</Link>
          </p>
        </div>
        <Button
          variant="danger"
          onClick={() => void api.archiveContact(contact.id).then(() => navigate('/crm/contacts'))}
        >
          Archive
        </Button>
      </div>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      <form onSubmit={onSave} className="mt-4 grid gap-3 rounded-[16px] border border-border bg-surface p-5 md:grid-cols-2">
        <input
          value={contact.email}
          onChange={(event) => setContact({ ...contact, email: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Title"
          value={contact.title ?? ''}
          onChange={(event) => setContact({ ...contact, title: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="Phone"
          value={contact.phone ?? ''}
          onChange={(event) => setContact({ ...contact, phone: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <input
          placeholder="LinkedIn"
          value={contact.linkedinUrl ?? ''}
          onChange={(event) => setContact({ ...contact, linkedinUrl: event.target.value })}
          className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
        />
        <textarea
          placeholder="Notes"
          value={contact.notes ?? ''}
          onChange={(event) => setContact({ ...contact, notes: event.target.value })}
          className="min-h-20 rounded-[10px] border border-border px-3 py-2 text-[14px] md:col-span-2"
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
      <div className="mt-4">
        <CrmActivityPanel subjectType="CONTACT" subjectId={contact.id} />
      </div>
    </div>
  );
}
