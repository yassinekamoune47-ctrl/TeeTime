import { featureFlags } from '@/routes/feature-flags';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { GiGolfTee } from 'react-icons/gi';
import { ArrowDown } from 'lucide-react';
const GolfBall3D = lazy(() => import('./GolfBall3D'));

export default function Hero() {
  const { t } = useTranslation('landing');
  const sectionRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const callback = window.requestIdleCallback(() => setReady(true), { timeout: 450 });
      return () => window.cancelIdleCallback(callback);
    }

    const frame = window.setTimeout(() => setReady(true), 0);
    return () => window.clearTimeout(frame);
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative flex min-h-[calc(100svh-5rem)] items-end overflow-hidden bg-[#071b14]"
    >
      {/* Deep green backdrop with a warm gold halo */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_38%,rgba(201,168,76,0.22),transparent_48%),radial-gradient(circle_at_15%_10%,rgba(45,106,79,0.55),transparent_55%),linear-gradient(160deg,#0a241a_0%,#103526_48%,#061711_100%)]" />
      <div
        className="absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.24) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.24) 1px, transparent 1px)',
          backgroundSize: '88px 88px',
          maskImage: 'radial-gradient(circle at 65% 45%, black 10%, transparent 70%)',
        }}
      />
      <div className="pointer-events-none absolute right-[12%] top-1/2 h-[28rem] w-[28rem] -translate-y-1/2 rounded-full bg-primary/15 blur-[110px]" />

      {/* Interactive 3D golf ball, scoped to this section only */}
      {ready && <Suspense fallback={null}><GolfBall3D sectionRef={sectionRef} /></Suspense>}

      {/* Contrast layers for the copy */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(4,18,12,0.92)_0%,rgba(4,18,12,0.62)_38%,rgba(4,18,12,0.08)_72%,transparent_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#05140e] via-[#05140e]/70 to-transparent" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-14 pt-20 sm:px-8 md:pb-20 lg:px-12">
        <p className="inline-flex items-center gap-3 rounded-full border border-gold-highlight/25 bg-black/20 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold-highlight backdrop-blur-sm">
          <span className="h-px w-6 bg-gold-highlight/70" />
          {t('hero.eyebrow')}
        </p>

        <h1 className="hero-title mt-5 max-w-2xl leading-[1.06] text-white md:text-[56px]">
          {t('hero.title')}
        </h1>

        <p className="mt-5 max-w-xl text-sm leading-relaxed text-on-forest-muted md:text-base">
          {t(featureFlags.reservations && featureFlags.memberships && featureFlags.shop ? 'hero.tagline' : 'hero.tournamentsTagline')}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5 md:mt-10">
          <Link
            to={featureFlags.reservations ? "/reservations" : "/tournaments"}
            className="inline-flex min-h-12 items-center gap-2.5 rounded-xl gold-action px-7 py-3 text-sm font-semibold shadow-[0_12px_30px_-10px_rgba(201,168,76,0.75)] transition-all hover:-translate-y-0.5 md:px-9"
          >
            <GiGolfTee size={18} />
            {t(featureFlags.reservations ? 'hero.cta' : 'nav.Tournaments')}
          </Link>
          {featureFlags.memberships && <Link
            to="/memberships"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-gold-highlight/35 bg-white/5 px-7 py-3 text-sm font-medium text-on-forest backdrop-blur-sm transition-colors hover:border-gold-highlight hover:bg-white/10 hover:text-gold-highlight md:px-9"
          >
            {t('hero.secondaryCta')}
          </Link>}
          <Link
            to="/shop"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-gold-highlight/35 bg-white/5 px-7 py-3 text-sm font-medium text-on-forest backdrop-blur-sm transition-colors hover:border-gold-highlight hover:bg-white/10 hover:text-gold-highlight md:px-9"
          >
            {t('hero.shopCta')}
          </Link>
        </div>

        <div className="mt-12 flex items-center gap-3 text-[11px] uppercase tracking-[0.3em] text-on-forest-muted/65 md:mt-14">
          <ArrowDown size={14} className="text-gold-highlight" />
          {t('hero.scroll')}
        </div>
      </div>
    </section>
  );
}
