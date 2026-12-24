import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/features/auth/store';
import { getApiErrorMessage } from '@/lib/apiError';
import { useCartStore } from '@/store/cart.store';
import { useCreateOrder } from '../hooks/useShop';

const money = (n: number) => new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 }).format(n);

export default function CheckoutPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const items = useCartStore((state) => state.items);
  const clearCart = useCartStore((state) => state.clearCart);
  const createOrder = useCreateOrder();
  const requestKey = useRef(crypto.randomUUID());
  const [fullName, setFullName] = useState(user ? `${user.firstName} ${user.lastName}`.trim() : '');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const submit = () => {
    if (!items.length) return;
    createOrder.mutate({ items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })), notes: items.map((item) => item.notes).filter(Boolean).join(' · ').slice(0, 500), idempotencyKey: requestKey.current, deliveryFullName: fullName.trim(), deliveryPhone: phone.trim(), deliveryCity: city.trim(), deliveryAddress: address.trim() }, {
      onSuccess: (response) => { const order = response.data.data; clearCart(); toast.success(`Commande ${order.orderNumber ?? ''} enregistrée`, { description: 'Le club va confirmer votre commande.' }); navigate('/orders'); },
      onError: (error) => toast.error(getApiErrorMessage(error, 'Impossible de créer la commande. Vérifiez le stock et réessayez.')),
    });
  };
  if (!items.length) return <main className="mx-auto max-w-3xl px-4 py-12"><Card className="p-8 text-center"><h1 className="font-serif text-2xl text-brand-green">Votre panier est vide</h1><Button className="mt-5" onClick={() => navigate('/shop')}>Retour à la boutique</Button></Card></main>;
  if (!user) return <main className="mx-auto max-w-3xl px-4 py-12"><Card className="p-8 text-center"><h1 className="font-serif text-2xl text-brand-green">Connectez-vous pour commander</h1><Button className="mt-5" onClick={() => navigate('/login?redirect=/checkout')}>Se connecter</Button></Card></main>;
  return <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]"><section><h1 className="mb-2 font-serif text-3xl font-bold text-brand-green">Validation de la commande</h1><p className="mb-6 text-sm text-muted-foreground">Commande auprès de {items[0].clubName ?? 'TeeTime'}</p><Card className="grid gap-4 p-5 sm:grid-cols-2">
    <label className="grid gap-1.5 text-sm">Nom complet<Input autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} required/></label>
    <label className="grid gap-1.5 text-sm">Téléphone<Input autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} required/></label>
    <label className="grid gap-1.5 text-sm">Ville<Input autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} required/></label>
    <label className="grid gap-1.5 text-sm sm:col-span-2">Adresse complète<Input autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} required/></label>
  </Card></section><Card className="h-fit p-5"><h2 className="font-serif text-xl font-bold text-brand-green">Votre commande</h2><div className="my-4 divide-y divide-border">{items.map((item) => <div key={item.id} className="flex justify-between gap-3 py-3 text-sm"><span className="min-w-0">{item.name} × {item.quantity}</span><span className="shrink-0">{money(item.price * item.quantity)} DH</span></div>)}</div><div className="mb-5 flex justify-between border-t border-border pt-4 font-semibold"><span>Total</span><span className="text-brand-green">{money(total)} DH</span></div><Button className="w-full" disabled={createOrder.isPending || !fullName.trim() || !phone.trim() || !city.trim() || !address.trim()} onClick={submit}>{createOrder.isPending ? 'Enregistrement…' : 'Confirmer ma commande'}</Button><p className="mt-3 text-xs text-muted-foreground">Le paiement n’est pas prélevé en ligne. Le club vous contactera pour la suite.</p></Card></main>;
}
