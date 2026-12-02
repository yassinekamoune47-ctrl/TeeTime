import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';

export function WorkspaceLoading() {
  const { t } = useTranslation('app');
  return <div className="grid min-h-[60vh] place-items-center bg-background p-4" role="status" aria-busy="true">
    <Card className="flex flex-row items-center gap-3 px-5 py-4 text-sm font-medium">
      <span aria-hidden className="size-5 rounded-full border-2 border-primary/35 border-t-secondary motion-safe:animate-spin" />
      {t('routeStatus.loading')}
    </Card>
  </div>;
}
