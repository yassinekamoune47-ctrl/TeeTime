import { CircleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuthStore } from '@/features/auth/store';
import { homeForRole } from '@/routes/navigation';

export function WorkspaceError() {
  const role = useAuthStore(state => state.user?.role);

  return <main className="grid min-h-[75vh] place-items-center bg-background p-4">
    <Card className="w-full max-w-md gap-4 p-6 sm:p-8">
      <CircleAlert className="size-6 text-destructive" aria-hidden />
      <h1 className="font-serif text-2xl font-semibold text-brand-green">Impossible de charger cette page</h1>
      <p className="text-sm text-muted-foreground">Réessayez dans un instant ou revenez à l’accueil.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => window.location.reload()}>Réessayer</Button>
        <Button variant="outline" nativeButton={false} render={<Link to={homeForRole(role)} />}>Accueil</Button>
      </div>
    </Card>
  </main>;
}
