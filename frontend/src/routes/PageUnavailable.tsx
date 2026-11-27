import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function PageUnavailable() {
  return (
    <main className="grid min-h-[calc(100svh-5rem)] place-items-center bg-background px-4 py-10">
      <Card className="w-full max-w-md text-center">
        <CardContent className="space-y-4 px-5 py-6 sm:px-8">
          <h1 className="page-title text-brand-green">Page indisponible</h1>
          <p className="page-description">Cette page est actuellement indisponible sur APEX Network.</p>
          <Button nativeButton={false} render={<Link to="/tournaments" />}>
            Voir les tournois <ArrowRight aria-hidden />
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
