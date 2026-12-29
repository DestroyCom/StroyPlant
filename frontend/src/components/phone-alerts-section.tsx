import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/format-error';
import { trpc } from '@/lib/trpc';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';

const DEFAULT_SERVER_URL = 'https://ntfy.sh';

// Same rules as the backend's zod input, whose raw error is unreadable in a toast.
function validationError(serverUrl: string, topic: string | null): string | null {
  if (topic && !/^[-_A-Za-z0-9]{1,64}$/.test(topic)) {
    return 'Le sujet ne peut contenir que des lettres, chiffres, tirets et underscores (64 maximum).';
  }
  if (!/^https?:\/\//.test(serverUrl) || !URL.canParse(serverUrl)) return "L'adresse du serveur doit commencer par https:// ou http://.";
  return null;
}

// On ntfy.sh the topic name is the only protection, so it has to be impossible to guess.
function generateTopic(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `stroyplant-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function PhoneAlertsSection() {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery(trpc.notifications.get.queryOptions());

  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [topic, setTopic] = useState('');

  useEffect(() => {
    if (!settings) return;
    setServerUrl(settings.ntfyServerUrl);
    setTopic(settings.ntfyTopic ?? '');
  }, [settings]);

  const upsertMutation = useMutation(
    trpc.notifications.upsert.mutationOptions({
      onSuccess: (saved) => {
        void queryClient.invalidateQueries({ queryKey: trpc.notifications.get.queryKey() });
        toast.success(saved.ntfyTopic ? 'Alertes téléphone activées' : 'Alertes téléphone désactivées');
      },
      onError: (error) => {
        toast.error("Échec de l'enregistrement", { description: getErrorMessage(error) });
      },
    }),
  );

  const testMutation = useMutation(
    trpc.notifications.sendTest.mutationOptions({
      onSuccess: () => toast.success('Notification de test envoyée', { description: 'Elle doit arriver sur ton téléphone.' }),
      onError: (error) => {
        toast.error('Échec du test', { description: getErrorMessage(error) });
      },
    }),
  );

  const values = { ntfyServerUrl: serverUrl.trim() || DEFAULT_SERVER_URL, ntfyTopic: topic.trim() || null };
  const invalid = validationError(values.ntfyServerUrl, values.ntfyTopic);
  const isSaved = values.ntfyServerUrl === settings?.ntfyServerUrl && values.ntfyTopic === settings?.ntfyTopic;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <CardTitle>Alertes sur téléphone</CardTitle>
          {settings && (
            <Badge variant={settings.ntfyTopic ? 'success' : 'secondary'} className="ml-auto">
              {settings.ntfyTopic ? 'Activées' : 'Désactivées'}
            </Badge>
          )}
        </div>
        <CardDescription>
          Une notification quand le réservoir d'un Parrot Pot passe sous 20 %, quand il est vide, ou quand un pot ne répond plus depuis 6
          heures. Installe l'app ntfy, puis abonne-toi au sujet ci-dessous. Laisse le sujet vide pour désactiver.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="ntfy-topic">Sujet ntfy</Label>
          <div className="flex gap-2">
            <Input id="ntfy-topic" value={topic} onChange={(event) => setTopic(event.target.value)} />
            <Button variant="outline" onClick={() => setTopic(generateTopic())}>
              Générer
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Garde-le secret : sur ntfy.sh, quiconque le connaît peut lire tes alertes.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="ntfy-server">Serveur ntfy</Label>
          <Input id="ntfy-server" value={serverUrl} onChange={(event) => setServerUrl(event.target.value)} />
        </div>
        {invalid && <p className="text-sm text-destructive">{invalid}</p>}
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!settings || isSaved || !!invalid || upsertMutation.isPending}
            onClick={() => upsertMutation.mutate(values)}
          >
            Enregistrer
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!isSaved || !settings?.ntfyTopic || testMutation.isPending}
            onClick={() => testMutation.mutate()}
          >
            Envoyer un test
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Si le serveur StroyPlant est éteint ou n'a plus Internet, aucune alerte ne peut partir.
        </p>
      </CardContent>
    </Card>
  );
}
