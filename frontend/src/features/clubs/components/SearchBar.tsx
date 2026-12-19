import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Search, UsersRound, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import FilterDialog, { type FilterValues } from './FilterDialog';
import type { ClubSearchCriteria } from '../hooks/useClubSearch';

interface SearchBarProps {
  onSearch: (criteria: ClubSearchCriteria) => void;
  onReset: () => void;
}

export default function SearchBar({ onSearch, onReset }: SearchBarProps) {
  const { t } = useTranslation('clubs');
  const [city, setCity] = useState('');
  const [clubName, setClubName] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterValues>({
    date: '',
    timeFrom: '',
    timeTo: '',
    players: '',
    holes: '',
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSearch({ city, clubName });
  };

  const handleReset = () => {
    setCity('');
    setClubName('');
    setFilters({ date: '', timeFrom: '', timeTo: '', players: '', holes: '' });
    onReset();
  };

  return (
    <form onSubmit={handleSubmit} className="w-full py-5 md:py-6">
      <div className="page-panel flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        {/* City + Club name */}
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative min-w-0">
                <MapPin size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green" />
                <Input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('search.cityPlaceholder')}
                    aria-label={t('search.city')}
                    className="pl-10"
                />
            </div>

            <div className="relative min-w-0">
                <UsersRound size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green"/>
                <Input
                    type="text"
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    placeholder={t('search.clubNamePlaceholder')}
                    aria-label={t('search.clubName')}
                    className="pl-10"
                />
            </div>
        </div>

        {/* Filter + Reset + Search buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="gap-2"
            onClick={() => setFilterOpen(true)}
          >
            <SlidersHorizontal size={18} />
            <span className="hidden sm:inline">{t('search.filter')}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="gap-2"
            onClick={handleReset}
          >
            <RotateCcw size={18} />
            <span className="hidden sm:inline">{t('search.reset')}</span>
          </Button>

          <Button type="submit" size="lg" className="gap-2">
            <Search size={18} />
            <span>{t('search.button')}</span>
          </Button>
        </div>
      </div>

      {/* Filter popup */}
      <FilterDialog
        open={filterOpen}
        onOpenChange={setFilterOpen}
        values={filters}
        onChange={setFilters}
      />
    </form>
  );
}