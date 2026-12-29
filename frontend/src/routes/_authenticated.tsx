import { createFileRoute, ErrorComponent, type ErrorComponentProps, Outlet, redirect, useRouter } from '@tanstack/react-router';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { checkSession, SessionCheckError } from '@/lib/session-check';

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ location }) => {
    const session = await checkSession(() => authClient.getSession());
    if (!session) {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
    return { user: session.user };
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
  errorComponent: AuthenticatedError,
});

function AuthenticatedError({ error }: ErrorComponentProps) {
  const router = useRouter();
  // Errors thrown by child pages bubble up here too: keep the router's default display for those.
  if (!(error instanceof SessionCheckError)) return <ErrorComponent error={error} />;

  return (
    <div className="flex h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-medium">Le serveur ne répond pas correctement.</p>
      <p className="max-w-sm text-sm text-muted-foreground">Ta session n'a pas pu être vérifiée. Réessaie dans une minute.</p>
      <Button onClick={() => router.invalidate()}>Réessayer</Button>
    </div>
  );
}
