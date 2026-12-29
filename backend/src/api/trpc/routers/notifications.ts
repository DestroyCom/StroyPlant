import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { sendNtfy } from '../../../notifications/ntfy.js';
import { getNotificationSettings, getNtfyTarget, upsertNotificationSettings } from '../../../notifications/settings.js';
import { protectedProcedure, router } from '../trpc.js';

export const notificationsRouter = router({
  get: protectedProcedure.query(() => getNotificationSettings()),

  upsert: protectedProcedure
    .input(
      z.object({
        ntfyServerUrl: z.url({ protocol: /^https?$/, error: 'Adresse du serveur ntfy invalide' }),
        ntfyTopic: z
          .string()
          .regex(/^[-_A-Za-z0-9]{1,64}$/, 'Le sujet ne peut contenir que des lettres, chiffres, tirets et underscores (64 maximum)')
          .nullable(),
      }),
    )
    .mutation(({ input }) => upsertNotificationSettings(input)),

  sendTest: protectedProcedure.mutation(async () => {
    const target = await getNtfyTarget();
    if (!target) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: "Enregistre d'abord un sujet ntfy." });
    try {
      await sendNtfy(target, { title: 'Test StroyPlant', message: 'Les alertes arrivent bien sur ce téléphone.', priority: 3 });
    } catch (error) {
      throw new TRPCError({ code: 'BAD_GATEWAY', message: error instanceof Error ? error.message : String(error) });
    }
  }),
});
