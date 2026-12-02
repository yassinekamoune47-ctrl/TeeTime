import { optimizedImage } from '@/lib/optimized-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';
import { useProduct } from '../hooks/useShop';
import OrderDialog from '../components/OrderDialog';

const money = (value: number) =>
  new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 0 }).format(value);

export default function ProductDetailPage() {
  const { t } = useTranslation('shop');
  const { productId } = useParams<{ productId: string }>();
  const { data: product, isLoading, isError } = useProduct(productId);
  const [ordering, setOrdering] = useState(false);
  const [imageHovered, setImageHovered] = useState(false);

  useAuth();

  return (
    <div className="flex min-h-screen flex-col">

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <Link
          to="/shop"
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft size={16} />
          {t('detail.back')}
        </Link>

        {isLoading ? (
          <div className="h-[420px] animate-pulse rounded-xl bg-muted" />
        ) : isError || !product ? (
          <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            {isError ? t('page.error') : t('detail.notFound')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-8 rounded-3xl border border-white/80 bg-white/95 dark:border-border dark:bg-card p-5 shadow-xl shadow-secondary/5 md:grid-cols-2 md:p-8">
            <div
              onMouseEnter={() => setImageHovered(true)}
              onMouseLeave={() => setImageHovered(false)}
              className="relative overflow-hidden rounded-2xl border border-border bg-muted shadow-md"
            >
              <img
                src={optimizedImage(product.imageUrl || '/section1.png')}
                fetchPriority="high"
                alt={product.name}
                className="aspect-square h-full w-full object-cover"
              />
              {product.hoverImageUrl && (
                <img
                  src={optimizedImage(product.hoverImageUrl)}
                  alt=""
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 aspect-square h-full w-full object-cover transition-opacity duration-500 ease-out ${
                    imageHovered ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}
            </div>

            <div className="flex flex-col justify-center gap-5">
              <Badge className="w-fit border border-primary bg-primary/10 text-primary">
                {t(`categories.${product.category}`, { defaultValue: product.category })}
              </Badge>

              <h1 className="font-serif text-3xl font-bold text-brand-green">{product.name}</h1>

              <span
                className={cn(
                  'text-2xl font-semibold',
                  product.price === null ? 'text-muted-foreground' : 'text-primary',
                )}
              >
                {product.price === null
                  ? t('page.priceOnRequest')
                  : t('page.price', { price: money(product.price) })}
              </span>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium uppercase tracking-widest text-primary">
                  {t('detail.description')}
                </span>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {product.description || '—'}
                </p>
              </div>

              <Button
                size="lg"
                className="mt-2 w-full gap-2 sm:w-fit"
                disabled={product.price === null}
                onClick={() => setOrdering(true)}
              >
                <ShoppingBag size={18} />
                {t('detail.order')}
              </Button>
            </div>
          </div>
        )}
      </main>

      <Footer />

      {product && ordering && (
        <OrderDialog
          key={product.id}
          product={product}
          onClose={() => setOrdering(false)}
        />
      )}
    </div>
  );
}
