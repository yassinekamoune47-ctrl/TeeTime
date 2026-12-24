import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
  id: string;
  productId: string;
  variantId?: string;
  name: string;
  imageUrl?: string;
  price: number;
  quantity: number;
  clubId: string | null;
  clubName: string | null;
  size?: string;
  color?: string;
  stock: number;
  notes?: string;
}

interface CartState {
  items: CartItem[];
  addItem: (item: CartItem) => boolean;
  setQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>()(persist((set, get) => ({
  items: [],
  addItem: (item) => {
    const { items } = get();
    if (items.length && items.some((current) => current.clubId !== item.clubId)) return false;
    const existing = items.find((current) => current.id === item.id);
    if (existing) {
      set({ items: items.map((current) => current.id === item.id ? { ...current, quantity: Math.min(current.stock, current.quantity + item.quantity) } : current) });
    } else set({ items: [...items, { ...item, quantity: Math.min(item.stock, item.quantity) }] });
    return true;
  },
  setQuantity: (id, quantity) => set((state) => ({ items: state.items.map((item) => item.id === id ? { ...item, quantity: Math.max(1, Math.min(item.stock, Math.floor(quantity))) } : item) })),
  removeItem: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
  clearCart: () => set({ items: [] }),
}), { name: 'teetime-shop-cart', version: 2 }));
