import { useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import type { MyProfileRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-[12px] text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[13px] text-fg">{value?.trim() ? value : '—'}</p>
    </div>
  );
}

export function MyProfilePage() {
  const { session } = useSession();
  const [profile, setProfile] = useState<MyProfileRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarUrl = profile?.avatarUrl ?? session?.user.avatarUrl ?? null;
  const initials = (profile?.name ?? session?.user.name ?? '')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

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
    <section>
      <h1 className="text-[22px] font-semibold text-fg">My profile</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Directory information for your account. Compensation and other sensitive fields are not shown.
      </p>

      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

      <div className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
        {!profile && !error ? <ModuleSkeleton className="h-24 rounded-[10px]" /> : null}
        {profile ? (
          <div className="mb-4 flex items-center gap-3">
            {avatarUrl && !avatarFailed ? (
              <img
                src={avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success text-[14px] font-semibold text-on-brand">
                {initials}
              </span>
            )}
          </div>
        ) : null}
        {profile ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" value={profile.name} />
            <Field label="Work email" value={profile.email} />
            <Field label="Personal / secondary email" value={profile.personalEmail} />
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
      </div>
    </section>
  );
}
