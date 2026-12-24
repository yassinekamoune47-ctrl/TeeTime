import { useState } from 'react';
import { useDebouncedSearch } from '@/hooks/useDebouncedSearch';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Search, ShoppingBag, ShoppingCart, Sparkles, Tag } from 'lucide-react';
import Footer from '@/components/layout/Footer';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';
import { useProducts } from '../hooks/useShop';
import { PRODUCT_CATEGORIES, type Product } from '../types';
import OrderDialog from '../components/OrderDialog';
import ProductHoverImage from '../components/ProductHoverImage';
import { useCartStore } from '@/store/cart.store';

const money = (value: number) =>
  new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 0 }).format(value);

function ProductThumb({ product }: { product: Product }) {
  return (
    <Link to={`/shop/${product.id}`} className="block">
      <ProductHoverImage product={product} className="aspect-square w-full" />
    </Link>
  );
}

export default function ShopPage() {
  const { t } = useTranslation('shop');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const cartCount = useCartStore((state) => state.items.reduce((sum, item) => sum + item.quantity, 0));
  const deferredSearch = useDebouncedSearch(search);

  // Hydrate the auth store so an existing session is recognised before ordering
  useAuth();

  const { data: products = [], isLoading, isError } = useProducts({
    category: category || undefined,
    search: deferredSearch.trim() || undefined,
  });

  return (
    <div className="flex min-h-screen flex-col">

      <main className="w-full flex-1">
        <section className="relative overflow-hidden bg-secondary px-4 py-14 text-white sm:px-6 sm:py-18"><div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(203,164,79,0.3),transparent_40%)]" /><div className="relative mx-auto max-w-7xl space-y-3"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-gold-highlight"><Sparkles size={15} /> Teepal Collection</div><h1 className="hero-title">{t('page.title')}</h1><p className="max-w-2xl text-sm text-on-forest-muted sm:text-base">{t('page.subtitle')}</p></div></section>

        <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-5 flex justify-end"><Link to="/cart" className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-brand-green hover:border-primary/50"><ShoppingCart size={16}/>Panier{cartCount ? ` · ${cartCount}` : ''}</Link></div>

        <div className="mb-8 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-panel sm:p-5">
          <div className="relative max-w-xl">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('page.searchPlaceholder')}
              className="border-primary pl-10 placeholder:text-secondary"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={category === '' ? 'secondary' : 'outline'}
              onClick={() => setCategory('')}
              className="gap-1"
            >
              <Tag size={14} />
              {t('page.all')}
            </Button>
            {PRODUCT_CATEGORIES.map((key) => (
              <Button
                key={key}
                size="sm"
                variant={category === key ? 'secondary' : 'outline'}
                onClick={() => setCategory(key)}
              >
                {t(`categories.${key}`)}
              </Button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-[330px] animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            {t('page.error')}
          </p>
        ) : products.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            {t('page.empty')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <Card key={product.id} className="group flex flex-col overflow-hidden rounded-2xl border-border bg-card p-0 shadow-panel transition duration-300 hover:-translate-y-1 hover:shadow-xl">
                <ProductThumb product={product} />

                <div className="flex flex-1 flex-col gap-3 p-5">
                  <span className="text-[11px] font-medium uppercase tracking-widest text-primary">
                    {t(`categories.${product.category}`, { defaultValue: product.category })}
                  </span>
                  {product.clubName && <span className="text-xs font-medium text-muted-foreground">{product.clubName}</span>}
                  <span className={`text-xs ${(product.availableStock ?? product.stock ?? 0) > 0 ? 'text-muted-foreground' : 'text-destructive'}`}>
                    {(product.availableStock ?? product.stock ?? 0) > 0 ? `Disponible · ${product.availableStock ?? product.stock} en stock` : 'Rupture de stock'}
                  </span>
                  <Link
                    to={`/shop/${product.id}`}
                    className="title-hover line-clamp-2 font-serif text-base font-bold text-brand-green hover:text-primary"
                  >
                    {product.name}
                  </Link>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{product.description}</p>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                    <span
                      className={cn(
                        'font-semibold',
                        product.price === null ? 'text-muted-foreground' : 'text-brand-green',
                      )}
                    >
                      {product.price === null
                        ? t('page.priceOnRequest')
                        : t('page.price', { price: money(product.price) })}
                    </span>
                    <Button
                      size="sm"
                      className="gap-1"
                      disabled={product.price === null || (product.availableStock ?? product.stock ?? 0) < 1}
                      onClick={() => setSelectedProduct(product)}
                    >
                      <ShoppingBag size={14} />
                      {t('page.order')}
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
        </div>
      </main>

      <Footer />

      {selectedProduct && (
        <OrderDialog
          key={selectedProduct.id}
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}
