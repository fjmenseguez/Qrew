import { useEffect, useState } from 'react';
import type { MyProfileRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { SettingsSection } from './settings-section.js';

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-[12px] text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[13px] text-fg">{value?.trim() ? value : '—'}</p>
    </div>
  );
}

export function MyProfileCard() {
  const [profile, setProfile] = useState<MyProfileRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .myProfile()
      .then(setProfile)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load profile.');
      });
  }, []);

  const holiday =
    profile?.holidayGroupName || profile?.holidayCountries.length
      ? [profile.holidayGroupName, profile.holidayCountries.length ? profile.holidayCountries.join(', ') : null]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <SettingsSection
      title="My profile"
      helper="Directory information for your account. Compensation and other sensitive fields are not shown."
    >
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      {!profile && !error ? <div className="h-24 animate-pulse rounded-[10px] bg-muted" /> : null}
      {profile ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" value={profile.name} />
          <Field label="Email" value={profile.email} />
          <Field label="Roles" value={profile.roles.join(', ')} />
          <Field label="Job title" value={profile.jobTitle} />
          <Field label="Department" value={profile.department} />
          <Field label="Seniority" value={profile.seniority} />
          <Field label="Country" value={profile.country} />
          <Field label="Region" value={profile.region} />
          <Field label="Location" value={profile.location} />
          <Field label="Timezone" value={profile.timezone} />
          <Field label="Employment" value={profile.employmentType} />
          <Field label="Status" value={profile.status} />
          <Field label="Hire date" value={profile.hireDate} />
          <Field label="Manager" value={profile.managerName} />
          <Field label="Holiday calendar" value={holiday} />
        </dl>
      ) : null}
    </SettingsSection>
  );
}
