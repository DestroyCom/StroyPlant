import { prisma } from '../db/client.js';
import type { NtfyTarget } from './ntfy.js';

const SETTINGS_ID = 1;
export const DEFAULT_NTFY_SERVER_URL = 'https://ntfy.sh';

export interface NotificationSettingsValues {
  ntfyServerUrl: string;
  /** null = phone alerts disabled. */
  ntfyTopic: string | null;
}

export async function getNotificationSettings(): Promise<NotificationSettingsValues> {
  const settings = await prisma.notificationSettings.findUnique({ where: { id: SETTINGS_ID } });
  return { ntfyServerUrl: settings?.ntfyServerUrl ?? DEFAULT_NTFY_SERVER_URL, ntfyTopic: settings?.ntfyTopic ?? null };
}

export async function getNtfyTarget(): Promise<NtfyTarget | null> {
  const { ntfyServerUrl, ntfyTopic } = await getNotificationSettings();
  return ntfyTopic ? { serverUrl: ntfyServerUrl, topic: ntfyTopic } : null;
}

export async function upsertNotificationSettings(values: NotificationSettingsValues): Promise<NotificationSettingsValues> {
  const previous = await getNotificationSettings();
  const targetChanged = previous.ntfyServerUrl !== values.ntfyServerUrl || previous.ntfyTopic !== values.ntfyTopic;
  await prisma.$transaction([
    prisma.notificationSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...values }, update: values }),
    // What was announced on the old topic was not on the new one: ongoing problems must be sent again.
    ...(targetChanged ? [prisma.activeAlert.deleteMany()] : []),
  ]);
  return values;
}
