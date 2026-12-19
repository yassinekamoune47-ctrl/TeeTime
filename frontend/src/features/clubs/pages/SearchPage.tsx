
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import SearchBar from '../components/SearchBar';
import ClubCard from '../components/ClubCard';
import { useClubSearch, type ClubSearchCriteria } from '../hooks/useClubSearch';

const EMPTY_CRITERIA: ClubSearchCriteria = { city: '', clubName: '' };

export default function SearchPage() {
  const { t } = useTranslation('clubs');
  const [criteria, setCriteria] = useState<ClubSearchCriteria>(EMPTY_CRITERIA);

  const { data, isLoading, isError } = useClubSearch(criteria);
  const clubs = data ?? [];

  const hasSearch = criteria.city.trim() !== '' || criteria.clubName.trim() !== '';

  return (
    <div className="min-h-screen bg-background">

      <main>
        <section className="relative overflow-hidden bg-linear-to-br from-forest via-forest-elevated to-secondary text-on-forest">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(201,168,76,0.25),transparent_42%)]" />
          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <SearchBar
              onSearch={(next) => setCriteria(next)}
              onReset={() => setCriteria(EMPTY_CRITERIA)}
            />
          </div>
        </section>

        <section className="py-10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {isLoading ? (
              <p className="py-8 text-center">
                Chargement des clubs...
              </p>
            ) : isError ? (
              <p className="py-8 text-center text-destructive">
                Impossible de charger les clubs.
              </p>
            ) : clubs.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-8 text-center">
                <p className="text-sm">
                  {hasSearch
                    ? t('search.noResult', { criteria: [criteria.city, criteria.clubName].filter(Boolean).join(' · ') })
                    : 'Aucun club actif trouvé.'}
                </p>
                {hasSearch && (
                  <Button
                    variant="outline"
                    className="gap-2 border-primary text-brand-green"
                    onClick={() => setCriteria(EMPTY_CRITERIA)}
                  >
                    {t('search.reset')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex flex-col md:grid md:grid-cols-3 lg:grid-cols-4 gap-6">
                {clubs.map((club) => (
                  <ClubCard key={club.id} club={club} />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
