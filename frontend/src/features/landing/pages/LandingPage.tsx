import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Award, Flag, ShieldCheck, Trophy } from 'lucide-react';
import { featureFlags } from '@/routes/feature-flags';
import Footer from '@/components/layout/Footer';
import Hero from '../components/Hero';
import FeaturedProductsSection from '../components/FeaturedProductsSection';
import GolfCoursesSection from '../components/GolfCoursesSection';
import MembershipPlansSection from '../components/MembershipPlansSection';
import NewsletterSection from '../components/NewsletterSection';
import SectionHeading from '../components/SectionHeading';

export default function LandingPage() {
  const { t } = useTranslation('landing');

  const pillars = [
    { key: 'section1', icon: Flag, to: featureFlags.reservations ? '/reservations' : '/tournaments' },
    { key: 'section2', icon: Trophy, to: '/tournaments' },
    { key: 'section3', icon: Award, to: '/register' },
  ] as const;

  return (
    <div className="min-h-screen bg-background">
      <main>
        <Hero />

        <section className="relative overflow-hidden bg-surface py-16 md:py-24">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_10%,rgba(201,168,76,0.08),transparent_40%),radial-gradient(circle_at_90%_90%,rgba(45,106,79,0.08),transparent_40%)]" />
          <div className="relative mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
            <SectionHeading
              eyebrow={t('hero.eyebrow')}
              title={t('cta.title')}
              subtitle={t('cta.text')}
              action={
                <Link
                  to="/tournaments"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-secondary/25 bg-card px-5 py-2.5 text-sm font-medium text-brand-green shadow-xs transition-colors hover:border-primary hover:text-brand-ink"
                >
                  {t('nav.Tournaments')}
                  <ArrowUpRight size={16} />
                </Link>
              }
            />

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {pillars.map(({ key, icon: Icon, to }, idx) => (
                <article
                  key={key}
                  className="golf-card group relative flex flex-col p-7"
                >
                  <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/25 via-primary to-primary/25 opacity-75 transition-opacity group-hover:opacity-100" />
                  <div className="mb-5 flex items-center justify-between">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-action-muted text-action-ink ring-1 ring-action/15">
                      <Icon size={20} aria-hidden />
                    </span>
                    <span className="font-serif text-sm font-semibold text-primary">0{idx + 1}</span>
                  </div>
                  <h3 className="font-serif text-xl font-bold text-brand-green">
                    {t(`features.${key}.title`)}
                  </h3>
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {t(`features.${key}.text`)}
                  </p>
                  <Link
                    to={to}
                    className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink transition-colors hover:text-brand-green"
                  >
                    {t(`features.${key}.button`)}
                    <ArrowUpRight size={15} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </Link>
                </article>
              ))}
            </div>

            <div className="hero-banner mt-12 p-7 sm:p-10">
              <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-primary/20 blur-3xl" />
              <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
                <div className="max-w-2xl space-y-2">
                  <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.26em] text-gold-highlight">
                    <ShieldCheck size={14} aria-hidden /> TeeTime Executive
                  </p>
                  <h2 className="section-title text-on-forest">{t('cta.title')}</h2>
                  <p className="text-sm leading-relaxed text-on-forest-muted">{t('cta.text')}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link
                    to="/register"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl gold-action px-6 py-3 text-sm font-semibold shadow-md transition-transform hover:-translate-y-0.5"
                  >
                    {t('cta.button')}
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {featureFlags.shop && <FeaturedProductsSection />}
        {featureFlags.reservations && <GolfCoursesSection />}
        {featureFlags.memberships && <MembershipPlansSection />}
        {featureFlags.leCercle && <NewsletterSection />}
      </main>

      <Footer />
    </div>
  );
}
