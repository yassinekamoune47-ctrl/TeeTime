import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card.tsx';
import type {Course} from "@/features/courses/types.ts";

interface CourseCardProps {
  course: Course;
  onClick?: () => void;
}



export default function CourseCard({ course, onClick }: CourseCardProps) {
  const { t } = useTranslation('clubs');

  return (
    <Card 
        className="golf-card group cursor-pointer overflow-hidden p-0 md:h-full"
        onClick={onClick}
        >
      <div className="flex flex-col h-full">
        {/* Image */}
        <div className="relative w-full overflow-hidden">
            {/* If no image is available, display a placeholder */}
            {(!course.imagesUrls || course.imagesUrls.length === 0)
                ? <div className="bg-muted h-52 w-full" />
                : <img
                    src={course.imagesUrls[0]}
                    alt={course.name}
                    loading="lazy"
                    decoding="async"
                    className="h-48 w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105 md:h-52"
                />}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
            <span className="absolute bottom-3 left-3 rounded-full border border-white/25 bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              {course.holeCount} {t('course.holes')}
            </span>
        </div>

        {/* Info */}
        <div className="flex flex-1 flex-col gap-3 p-5 md:p-6">
          <h3 className="font-serif text-xl font-bold text-brand-green md:text-2xl">
            {course.name}
          </h3>

          <div className="mt-auto flex items-center justify-between border-t border-border/70 pt-3">
            {course.greenFee !== null ? (
              <p className="font-serif text-xl font-semibold text-primary md:text-2xl">
                {course.greenFee} {t('course.currency')}
                <span className="font-sans text-xs font-normal text-muted-foreground"> / {t('course.perPlayer')}</span>
              </p>
            ) : (
              <p className="font-serif text-base text-muted-foreground md:text-lg">
                {t('course.priceOnRequest')}
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}