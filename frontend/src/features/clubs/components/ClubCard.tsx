import { optimizedImage } from '@/lib/optimized-image';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MapPin, Flag, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { Club } from '../types';

interface ClubCardProps {
  club: Club;
}

export default function ClubCard({ club }: ClubCardProps) {
  const { t } = useTranslation('clubs');
  const navigate = useNavigate();

  return (
    <Card
      className="golf-card group cursor-pointer overflow-visible p-0"
      onClick={() => navigate(`/reservations/${club.id}`)}
    >
      {/* Cover image — short */}
      <div className="relative h-24 w-full overflow-hidden rounded-t-2xl">
        <img
          src={optimizedImage(club.coverURL)}
          loading="lazy"
          decoding="async"
          alt={club.name}
          className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
      </div>

      {/* Logo — centered, overlapping cover */}
      <div className="flex justify-center">
        <img
          src={optimizedImage(club.logoURL)}
          loading="lazy"
          decoding="async"
          alt={club.name}
          className="relative z-10 h-16 w-16 -translate-y-8 rounded-full border-4 border-card bg-card object-cover shadow-md ring-1 ring-primary/30"
        />
      </div>

      {/* Info — pulled up to close gap */}
      <div className="-mt-4 flex flex-1 flex-col gap-2 px-5 pb-5">
        <h3 className="text-center font-serif text-lg font-bold text-brand-green">
          {club.name}
        </h3>

        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <MapPin size={12} className="text-primary" />
          <span>{club.city}</span>
        </div>

        <p className="line-clamp-2 text-center text-xs leading-relaxed text-muted-foreground">{club.description}</p>

        <div className="mt-auto flex items-center justify-between border-t border-border/70 pt-3 text-xs">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Flag size={12} className="text-primary" />
            <span>{club.courses.length} {t('club.courses')}</span>
          </div>

          <div className="flex items-center gap-1 font-semibold text-brand-ink transition-transform group-hover:translate-x-0.5">
            {t('club.viewCourses')}
            <ChevronRight size={14} />
          </div>
        </div>
      </div>
    </Card>
  );
}