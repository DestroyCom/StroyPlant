export class SessionCheckError extends Error {
  constructor(options?: ErrorOptions) {
    super('Impossible de vérifier la session', options);
    this.name = 'SessionCheckError';
  }
}

interface SessionResult<T> {
  data: T | null;
  error: { status: number } | null;
}

// Resolves to the session, or null only when the server really said "not signed in". A failed check
// (429, 5xx, backend restarting, network down) also comes back with data = null: treating it as
// "not signed in" sent a signed-in user to /login, so it throws instead.
export async function checkSession<T>(getSession: () => Promise<SessionResult<T>>): Promise<T | null> {
  let result: SessionResult<T>;
  try {
    result = await getSession();
  } catch (cause) {
    throw new SessionCheckError({ cause });
  }
  if (result.error && result.error.status !== 401) throw new SessionCheckError({ cause: result.error });
  return result.data;
}
