import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export default function Footer({ showDescription = true }: { showDescription?: boolean }) {
  const { t } = useTranslation('landing');

  return (
    <footer className="border-t border-[#101C2C]/10 bg-white text-[#101C2C]">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" aria-label="TeeTime — Accueil" className="flex shrink-0 items-center self-center">
            <img src="/teepal-logo.png" alt="TeeTime" className="h-12 w-auto max-w-[56vw] shrink-0 object-contain sm:h-14" />
          </Link>
          <span aria-hidden="true" className="footer-golf-ball size-9 shrink-0 md:size-12" />
        </div>
        {showDescription && <p className="max-w-2xl text-sm leading-relaxed text-[#101C2C]/80">
            {t('footer.description')}
        </p>}

        <hr className="border-[#101C2C]/10" />

        <div className="flex flex-col justify-between gap-2 text-xs text-[#101C2C]/70 sm:flex-row sm:items-center">
          <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
          <p className="tracking-wider uppercase text-[#006B50]">TeeTime International</p>
        </div>
      </div>
    </footer>
  );
}
