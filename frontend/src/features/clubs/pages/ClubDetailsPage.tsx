import { optimizedImage } from '@/lib/optimized-image';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, Flag } from 'lucide-react';
import Footer from '@/components/layout/Footer';
import CourseCard from '../../courses/components/CourseCard.tsx';
import CourseDialog from '../../courses/components/CourseDialog.tsx';
import type { Club } from '../types';
import type { Course } from '@/features/courses/types.ts';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import FilterDialog, { type FilterValues } from '../components/FilterDialog';
import { api } from '@/api/apiConfig';

export default function ClubDetailPage() {
  const { t } = useTranslation('clubs');
  const { clubId } = useParams();
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [club, setClub] = useState<Club | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!clubId) return;
    let cancelled = false;

    api.get(`/clubs/${clubId}`)
      .then((res) => {
        if (!cancelled && res.data?.data) {
          setClub(res.data.data);
          setFailed(false);
        }
      })
      .catch(() => {
        // No local catalogue to fall back on: clubs exist only in the database.
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clubId, attempt]);

  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterValues>({
    date: '',
    timeFrom: '',
    timeTo: '',
    players: '',
    holes: '',
 });

  if (loading && !club) {
    return (
      <div className="min-h-screen bg-background">
        <div className="py-10 text-center">
          <p role="status" className="text-muted-foreground">{t('common:clubLoading')}</p>
        </div>
      </div>
    );
  }

  if (!club) {
    return (
      <div className="min-h-screen bg-background">
        <div className="grid justify-items-center gap-3 py-16 text-center">
          <p role="alert" className="text-muted-foreground">
            {failed ? t('common:clubLoadError') : t('common:clubNotFound')}
          </p>
          {failed && (
            <Button variant="outline" onClick={() => setAttempt((count) => count + 1)}>
              {t('common:retry')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const handleCourseClick = (course: Course) => {
    setSelectedCourse(course);
    setDialogOpen(true);
  };

  return (
    <div className="min-h-screen bg-background">

      <main>

        {/* Club header — LinkedIn style: cover banner + logo on left */}
        <section className="py-8">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="page-panel overflow-hidden">
              {/* Cover image — full width banner */}
              <div className="relative h-40 w-full md:h-56">
                <img
                  src={optimizedImage(club.coverURL)}
                  fetchPriority="high"
                  alt={club.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              </div>

              {/* Logo + info — logo on left, overlapping cover */}
              <div className="flex flex-col items-center gap-2 px-6 pb-6 md:items-start">
                <img
                    src={optimizedImage(club.logoURL)}
                    alt={club.name}
                    className="relative z-10 h-24 w-24 -translate-y-12 rounded-2xl border-4 border-card bg-card object-cover shadow-lg ring-1 ring-primary/30 md:h-32 md:w-32"
                />
                <div className="-mt-8 flex flex-col items-center gap-2 text-center md:items-start md:text-left">
                    <h1 className="page-title text-brand-green">
                        {club.name}
                    </h1>
                    <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground md:justify-start">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={14} className="text-primary" />
                        <span>{club.city}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-action-muted px-2.5 py-0.5 text-xs font-medium text-action-ink">
                        <Flag size={12} />
                        <span>{club.courses.length} {t('club.courses')}</span>
                      </span>
                    </div>
                </div>
               </div>
            </div>

            {/* Description — below the header card */}
            {club.description && (
              <div className="page-panel mt-5 p-5 sm:p-6">
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{club.description}</p>
              </div>
            )}
          </div>
        </section>

        {/* Courses list */}
        <section className="border-t border-border py-10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-6 flex items-center justify-between gap-3">
                <h2 className="section-title text-brand-green">
                    {t('club.courses')}
                </h2>
                <Button
                    variant="outline"
                    size="lg"
                    className="gap-2"
                    onClick={() => setFilterOpen(true)}
                >
                    <SlidersHorizontal size={18} />
                    <span className="hidden md:inline">{t('search.filter')}</span>
                </Button>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {club.courses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  onClick={() => handleCourseClick(course)}
                />
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />

      <CourseDialog
        course={selectedCourse}
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setSelectedCourse(null);
        }}
      />

      <FilterDialog
        open={filterOpen}
        onOpenChange={setFilterOpen}
        values={filters}
        onChange={setFilters}
        showHoles
      />
    </div>
  );
}
