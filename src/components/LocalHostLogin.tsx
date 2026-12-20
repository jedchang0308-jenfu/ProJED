import { useState } from 'react';
import { APP_BRAND_NAME } from '../constants/brand';

export interface LocalHostPerson { id: string; label: string }

export function LocalHostLogin({ people }: { people: LocalHostPerson[] }) {
  const [selected, setSelected] = useState(people[0]?.id ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function login() {
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/local-host/login', { method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({person:selected}) });
      if (!response.ok) throw Error('登入失敗，請重新選擇測試身分。');
      window.location.reload();
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : '登入失敗');
      setPending(false);
    }
  }
  return <main className="viewport-page bg-slate-950 text-white grid place-items-center">
    <form className="w-80 space-y-5" onSubmit={event => {event.preventDefault(); void login();}}>
      <h1 className="text-2xl font-bold">{APP_BRAND_NAME} 本機開發</h1>
      <label className="block">測試身分
        <select className="block mt-2 w-full bg-slate-800 rounded p-3" value={selected}
          onChange={event => setSelected(event.target.value)} disabled={pending}>
          {people.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="w-full rounded bg-blue-600 p-3" disabled={pending}>{pending ? <span className="projet-wait">登入中…</span> : '登入'}</button>
    </form>
  </main>;
}
