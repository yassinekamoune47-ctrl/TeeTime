import { api } from '@/api/apiConfig';
import type { ProductOrderFilters, ProductOrderStatus } from '@/features/shop/types';

export interface PayOrderPayload {
  id: string;
  deliveryFullName: string;
  deliveryPhone: string;
  deliveryCity: string;
  deliveryAddress: string;
  deliveryDetails: string | null;
}

export interface VariantSubmission {
  size: string;
  color: string;
  stock: number;
}

export interface CreateOrderPayload {
  items?: Array<{ productId: string; variantId?: string; quantity: number }>;
  productId?: string;
  quantity?: number;
  size?: string; color?: string; notes?: string; idempotencyKey?: string;
  deliveryFullName?: string; deliveryPhone?: string; deliveryCity?: string; deliveryAddress?: string; deliveryDetails?: string | null;
}

export const shopApi = {
  getProducts: (params?: ProductOrderFilters & { featured?: boolean }, signal?: AbortSignal) => api.get('/products', { params, signal }),
  getProduct: (id: string) => api.get(`/products/${id}`),
  getManageProducts: () => api.get('/products/manage'),
  createProduct: (formData: FormData) => api.post('/products', formData),
  updateProduct: (id: string, formData: FormData) => api.post(`/products/${id}`, formData),
  updateProductVariants: (id: string, variants: VariantSubmission[]) =>
    api.put(`/products/${id}/variants`, { variants }),
  deleteProduct: (id: string) => api.delete(`/products/${id}`),
  getOrders: (status?: ProductOrderStatus) =>
    api.get('/product-orders', { params: { status: status || undefined } }),
  getMyOrders: () => api.get('/product-orders/mine'),
  createOrder: (data: CreateOrderPayload) => api.post('/product-orders', data),
  updateOrderStatus: (data: { id: string; status: 'CONFIRMED' | 'DELIVERED' | 'CANCELLED' | 'ACCEPTED' | 'REJECTED' }) =>
    api.put('/product-orders/update-status', data),
  getManagerSummary: () => api.get('/product-orders/manager-summary'),
  payOrder: (data: PayOrderPayload) => api.post('/product-orders/pay', data),
};
