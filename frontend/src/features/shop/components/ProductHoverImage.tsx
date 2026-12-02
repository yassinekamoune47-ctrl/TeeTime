import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { optimizedImage } from '@/lib/optimized-image';
import type { Product } from '../types';

interface ProductHoverImageProps {
  product: Product;
  className?: string;
}

export default function ProductHoverImage({ product, className }: ProductHoverImageProps) {
  const { t } = useTranslation('shop');
  const [showAlternate, setShowAlternate] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [tapped, setTapped] = useState(false);
  const showHoverImage = () => {
    setHovered(true);
    setShowAlternate(true);
  };

  const hasAlternateView = Boolean(product.hoverImageUrl);
  const revealed = hovered || tapped;

  // Touch screens have no hover: the first tap shows the back view and swallows
  // the click that would otherwise follow the surrounding product link.
  const handleTap = (event: React.TouchEvent<HTMLDivElement>) => {
    if (!hasAlternateView) return;
    event.preventDefault();
    event.stopPropagation();
    setShowAlternate(true);
    setTapped((value) => !value);
  };

  return (
    <div
      onMouseEnter={showHoverImage}
      onMouseLeave={() => setHovered(false)}
      onFocus={showHoverImage}
      onBlur={() => {
        setHovered(false);
        setTapped(false);
      }}
      onTouchEnd={handleTap}
      className={cn('relative overflow-hidden bg-muted', className)}
    >
      <img
        src={optimizedImage(product.imageUrl || '/section1.png')}
        alt={product.name}
        className={`h-full w-full object-cover transition-transform duration-500 ease-out ${revealed ? 'scale-105' : ''}`}
        loading="lazy"
        decoding="async"
      />
      {showAlternate && product.hoverImageUrl && (
        <img
          src={optimizedImage(product.hoverImageUrl)}
          decoding="async"
          alt={t('page.backViewAlt', { name: product.name })}
          aria-hidden={!revealed}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-all duration-500 ease-out ${
            revealed ? 'scale-105 opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {hasAlternateView && (
        <span className="pointer-events-none absolute bottom-2 right-2 hidden rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm [@media(hover:none)]:block">
          {tapped ? t('page.tapForFront') : t('page.tapForBack')}
        </span>
      )}
    </div>
  );
}
