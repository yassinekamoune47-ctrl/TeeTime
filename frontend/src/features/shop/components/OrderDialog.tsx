import { optimizedImage } from '@/lib/optimized-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useCartStore } from '@/store/cart.store';
import type { Product } from '../types';
import { variantStock } from '../variants';
import ProductVariantPicker from './ProductVariantPicker';

interface OrderDialogProps {
  product: Product;
  onClose: () => void;
}

export default function OrderDialog({ product, onClose }: OrderDialogProps) {
  const { t } = useTranslation('shop');
  const addItem = useCartStore((s) => s.addItem);
  const variants = product.variants ?? [];
  const requiresVariant = variants.length > 0;
  const firstColor = variants.find((variant) => variant.stock > 0)?.color ?? variants[0]?.color ?? null;
  const [color, setColor] = useState<string | null>(firstColor);
  const [size, setSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

  const selectedStock = variantStock(variants, color, size);
  const maxQuantity = requiresVariant ? Math.min(10, Math.max(1, selectedStock)) : Math.min(10, product.availableStock ?? product.stock ?? 0);
  const hasStock = variants.some((variant) => variant.stock > 0);
  const canSubmit =
    product.price !== null &&
    (requiresVariant ? (color !== null && size !== null && selectedStock > 0) : (product.availableStock ?? product.stock ?? 0) > 0);

  const price = product.price ?? 0;
  const total = price * quantity;

  const money = (value: number) =>
    new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 0 }).format(value);

  const handleColorChange = (nextColor: string) => {
    setColor(nextColor);

    if (size && variantStock(variants, nextColor, size) < 1) {
      setSize(null);
      setQuantity(1);
    }
  };

  const handleSizeChange = (nextSize: string) => {
    setSize(nextSize);
    const stock = variantStock(variants, color, nextSize);
    setQuantity((current) => Math.min(current, Math.min(10, Math.max(1, stock))));
  };

  const handleSubmit = () => {
    if (requiresVariant && (!color || !size)) {
      toast.error(t('detail.selectSize'));
      return;
    }

    const variant = requiresVariant ? variants.find((item) => item.size === size && item.color === color) : undefined;
    const stock = variant?.stock ?? product.availableStock ?? product.stock ?? 0;
    const added = addItem({ id: `${product.id}:${variant?.id ?? 'base'}`, productId: product.id, variantId: variant?.id, name: product.name, imageUrl: product.imageUrl, price, quantity, clubId: product.clubId ?? null, clubName: product.clubName ?? null, size: variant?.size, color: variant?.color, stock, notes: notes.trim() || undefined });
    if (!added) { toast.error('Le panier ne peut contenir que des produits d’un même club.'); return; }
    toast.success('Produit ajouté au panier', { description: product.clubName ?? undefined });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-2xl border-white/70 bg-surface shadow-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg text-brand-green">
            {t('detail.order')}
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/25 p-3">
          <img
            src={optimizedImage(product.imageUrl || '/section1.png')}
            alt={product.name}
            className="h-16 w-16 shrink-0 rounded-md object-cover"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="title-hover truncate text-sm font-semibold text-brand-green">{product.name}</span>
            <span className="text-xs text-muted-foreground">
              {money(price)} MAD
            </span>
          </div>
        </div>

        {requiresVariant && (
          <ProductVariantPicker
            variants={variants}
            color={color}
            size={size}
            onColorChange={handleColorChange}
            onSizeChange={handleSizeChange}
          />
        )}

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium tracking-widest text-primary">
            {t('detail.quantity')}
          </label>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              aria-label="-"
            >
              <Minus size={14} />
            </Button>
            <span className="w-8 text-center text-sm font-semibold">{quantity}</span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
              disabled={quantity >= maxQuantity}
              aria-label="+"
            >
              <Plus size={14} />
            </Button>
            <span className="ml-auto text-sm text-muted-foreground">
              {t('detail.total')} : <span className="font-semibold text-brand-green">{money(total)} MAD</span>
            </span>
          </div>
        </div>

        {requiresVariant && !hasStock && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
            {t('detail.outOfStock')}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium tracking-widest text-primary">
            {t('detail.notes')}
          </label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('detail.notesPlaceholder')}
            maxLength={500}
            className="border-border"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} type="button">
            {t('detail.close')}
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit} className="gap-2">
            <ShoppingBag size={16} />
            Ajouter au panier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
