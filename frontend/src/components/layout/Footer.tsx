import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export default function Footer({ showDescription = true }: { showDescription?: boolean }) {
  const { t } = useTranslation('landing');

  return (
    <footer className="bg-secondary text-secondary-foreground p-4">
      <div className="mx-auto flex flex-col max-w-7xl gap-6 px-6 py-10">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" aria-label="TeeTime Executive — Accueil">
            <img src="/teetime-logo.png" alt="TeeTime Executive" className="h-12 w-auto rounded-md md:h-20" />
          </Link>
          <span aria-hidden="true" className="footer-golf-ball size-9 shrink-0 md:size-12" />
        </div>
        {showDescription && <p className="text-md text-secondary-foreground/60">
            {t('footer.description')}
        </p>}

        <hr></hr>

        <p className="text-md text-secondary-foreground/60">
            {t('footer.rights', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}
