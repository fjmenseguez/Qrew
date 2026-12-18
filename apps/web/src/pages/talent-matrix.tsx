import { useEffect, useState } from 'react';
import { CardSkeleton } from '../components/page-skeleton.js';
import { Link } from 'react-router-dom';
import type { TalentMatrixRecord } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from '../lib/api.js';

export function TalentMatrixPage() {
  const [matrix, setMatrix] = useState<TalentMatrixRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .talentMatrix()
      .then(setMatrix)
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load matrix.');
        setMatrix({ skills: [], people: [] });
      });
  }, []);

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-fg">Skill matrix</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">Levels by person and skill for this organization.</p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {!matrix ? (
        <CardSkeleton className="mt-4 h-40" />
      ) : matrix.people.length === 0 ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-10 text-center">
          <p className="text-[13px] text-fg-secondary">Add people and skills to see the matrix.</p>
        </article>
      ) : (
        <article className="mt-4 overflow-x-auto rounded-[16px] border border-border bg-surface">
          <table className="min-w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] font-medium text-fg-secondary">
                <th className="px-5 py-2">Person</th>
                {matrix.skills.map((skill) => (
                  <th key={skill.id} className="px-5 py-2">
                    {skill.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.people.map((person) => (
                <tr key={person.id} className="border-t border-border">
                  <td className="px-5 py-3">
                    <Link to={`/talent/people/${person.id}`} className="font-medium">
                      {person.name}
                    </Link>
                    <p className="text-[12px] text-fg-muted">{person.department ?? person.status}</p>
                  </td>
                  {matrix.skills.map((skill) => {
                    const cell = person.skills.find((item) => item.skillId === skill.id);
                    return (
                      <td key={skill.id} className="px-5 py-3 text-fg-secondary">
                        {cell ? cell.level.slice(0, 3) : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
    </div>
  );
}
