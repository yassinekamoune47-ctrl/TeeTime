import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useCartStore } from '@/store/cart.store';

const money = (n: number) => new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 }).format(n);

export default function CartPage() {
  const navigate = useNavigate();
  const items = useCartStore((state) => state.items);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return <main className="mx-auto min-h-[65vh] w-full max-w-5xl px-4 py-8 sm:px-6">
    <Link to="/shop" className="mb-5 inline-flex items-center gap-2 text-sm text-brand-green hover:text-primary"><ArrowLeft size={16}/> Continuer mes achats</Link>
    <h1 className="mb-2 font-serif text-3xl font-bold text-brand-green">Mon panier</h1>
    <p className="mb-6 text-sm text-muted-foreground">{items.length ? `Boutique de ${items[0].clubName ?? 'TeeTime'}` : 'Votre panier est vide.'}</p>
    {!items.length ? <Card className="flex flex-col items-center gap-4 p-10 text-center"><ShoppingBag className="text-primary"/><p className="text-muted-foreground">Ajoutez des produits à votre panier pour commencer.</p><Button onClick={() => navigate('/shop')}>Découvrir la boutique</Button></Card> : <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="flex flex-col gap-3">{items.map((item) => <Card key={item.id} className="flex flex-wrap items-center gap-4 p-4">
        <img src={item.imageUrl || '/section1.png'} alt="" className="size-20 rounded-lg object-cover"/>
        <div className="min-w-0 flex-1"><h2 className="font-semibold text-brand-green">{item.name}</h2><p className="text-xs text-muted-foreground">{item.size ? `${item.size} · ` : ''}{item.color ?? ''}</p><p className="mt-1 text-sm">{money(item.price)} DH</p></div>
        <div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="Diminuer la quantité" disabled={item.quantity <= 1} onClick={() => setQuantity(item.id, item.quantity - 1)}><Minus size={14}/></Button><span className="w-7 text-center">{item.quantity}</span><Button variant="outline" size="icon" aria-label="Augmenter la quantité" disabled={item.quantity >= item.stock} onClick={() => setQuantity(item.id, item.quantity + 1)}><Plus size={14}/></Button></div>
        <span className="w-24 text-right font-semibold text-brand-green">{money(item.price * item.quantity)} DH</span><Button variant="ghost" size="icon" aria-label={`Retirer ${item.name}`} onClick={() => removeItem(item.id)}><Trash2 size={16}/></Button>
      </Card>)}</div>
      <Card className="h-fit p-5"><h2 className="font-serif text-xl font-bold text-brand-green">Récapitulatif</h2><div className="my-4 flex justify-between border-b border-border pb-4 text-sm"><span>Sous-total</span><span>{money(total)} DH</span></div><div className="mb-5 flex justify-between font-semibold"><span>Total</span><span className="text-brand-green">{money(total)} DH</span></div><Button className="w-full" onClick={() => navigate('/checkout')}>Valider ma commande</Button><p className="mt-3 text-center text-xs text-muted-foreground">Les prix et disponibilités seront revérifiés lors de la commande.</p></Card>
    </div>}
  </main>;
}
