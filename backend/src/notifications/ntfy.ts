import type { PhoneMessage } from './alertRules.js';

const SEND_TIMEOUT_MS = 10_000;

export interface NtfyTarget {
  serverUrl: string;
  topic: string;
}

// Publishes as JSON to the server root (https://docs.ntfy.sh/publish/#publish-as-json) rather than
// through headers, which can't carry accented titles. Throws on any failure: the caller must know
// the alert did not leave. Error messages never include the topic, which acts as a password.
export async function sendNtfy({ serverUrl, topic }: NtfyTarget, { title, message, priority }: PhoneMessage): Promise<void> {
  let response: Response;
  try {
    response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, title, message, priority, tags: ['potted_plant'] }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new Error(timedOut ? "Le serveur ntfy n'a pas répondu à temps." : 'Impossible de joindre le serveur ntfy.', { cause: error });
  }
  if (!response.ok) throw new Error(`Le serveur ntfy a refusé la notification (code ${response.status}).`);
}
