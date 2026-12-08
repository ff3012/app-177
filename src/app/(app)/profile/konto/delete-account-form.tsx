'use client';

import { useActionState } from 'react';
import { deleteOwnAccount, type DeleteAccountState } from './actions';

export function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState<DeleteAccountState, FormData>(deleteOwnAccount, {});

  return (
    <form action={formAction} className="flex max-w-[640px] flex-col gap-4 rounded-lg bg-surface p-4 shadow-card">
      <label className="flex flex-col gap-1 text-sm font-medium text-ink">
        Passwort zur Bestätigung
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          className="min-h-11 rounded-md border border-line-strong px-3 text-[15px] font-normal"
        />
      </label>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="confirm" className="mt-1 h-4 w-4" />
        <span>Ich möchte mein Konto unwiderruflich löschen.</span>
      </label>
      {state.error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-md bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? 'Konto wird gelöscht…' : 'Konto endgültig löschen'}
      </button>
    </form>
  );
}
