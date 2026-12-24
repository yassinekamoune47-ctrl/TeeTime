<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\Product;
use App\Models\ProductOrder;
use App\Models\ProductVariant;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProductOrderController extends Controller
{
    use ApiResponseTrait;

    public function index(Request $request, ClubScopeService $scope): JsonResponse
    {
        abort_unless($scope->isAdmin($request->user()) || $scope->isManager($request->user()), 403);
        $query = ProductOrder::with(['user', 'product.club', 'items'])->latest();
        $club = $scope->managedClub($request->user());
        abort_unless($scope->isAdmin($request->user()) || $club !== null, 403, 'Aucun club n’est affecté à ce compte.');
        if ($club) $query->where('club_id', $club->id);
        if ($request->filled('status')) $query->where('status', $request->string('status')->value());
        return $this->successResponse($query->get()->map(fn (ProductOrder $order) => $order->toDto())->values()->all(), 'Orders retrieved successfully');
    }

    public function mine(Request $request): JsonResponse
    {
        $orders = ProductOrder::with(['user', 'product.club', 'items'])->where('user_id', $request->user()->id)->latest()->get();
        return $this->successResponse($orders->map(fn (ProductOrder $order) => $order->toDto())->values()->all(), 'Orders retrieved successfully');
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'items' => 'sometimes|required|array|min:1|max:20',
            'items.*.productId' => 'required_with:items|integer|exists:products,id',
            'items.*.variantId' => 'nullable|integer|exists:product_variants,id',
            'items.*.quantity' => 'required_with:items|integer|min:1|max:20',
            'productId' => 'required_without:items|integer|exists:products,id',
            'quantity' => 'nullable|integer|min:1|max:20', 'size' => 'nullable|string|max:20',
            'color' => 'nullable|string|max:40', 'notes' => 'nullable|string|max:500',
            'idempotencyKey' => 'nullable|string|max:64',
            'deliveryFullName' => 'required_without:productId|string|max:100', 'deliveryPhone' => 'required_without:productId|string|max:30',
            'deliveryCity' => 'required_without:productId|string|max:100', 'deliveryAddress' => 'required_without:productId|string|max:255',
            'deliveryDetails' => 'nullable|string|max:500',
        ]);
        if (! empty($validated['idempotencyKey'])) {
            $existing = ProductOrder::with(['user', 'product.club', 'items'])->where('user_id', $user->id)->where('idempotency_key', $validated['idempotencyKey'])->first();
            if ($existing) return $this->successResponse($existing->toDto(), 'Order already created');
        }
        $requested = $validated['items'] ?? [[
            'productId' => $validated['productId'], 'quantity' => $validated['quantity'] ?? 1,
            'size' => $validated['size'] ?? null, 'color' => $validated['color'] ?? null,
        ]];
        $legacySingleProduct = empty($validated['items']);
        $stockErrorKey = $legacySingleProduct ? (array_key_exists('quantity', $validated) ? 'quantity' : 'size') : 'items';
        $delivery = collect(['delivery_full_name' => $validated['deliveryFullName'] ?? null, 'delivery_phone' => $validated['deliveryPhone'] ?? null, 'delivery_city' => $validated['deliveryCity'] ?? null, 'delivery_address' => $validated['deliveryAddress'] ?? null, 'delivery_details' => $validated['deliveryDetails'] ?? null]);

        try {
            $order = DB::transaction(function () use ($requested, $user, $validated, $delivery, $legacySingleProduct, $stockErrorKey): ProductOrder {
                $products = Product::with('variants')->whereIn('id', collect($requested)->pluck('productId')->unique())->orderBy('id')->lockForUpdate()->get()->keyBy('id');
                if ($products->count() !== collect($requested)->pluck('productId')->unique()->count()) throw ValidationException::withMessages(['items' => 'Un produit du panier n’est plus disponible.']);
                $clubIds = $products->pluck('club_id')->unique();
                if ($clubIds->count() !== 1) throw ValidationException::withMessages(['items' => 'Une commande ne peut contenir que des produits d’un même club.']);
                $lines = [];
                $total = 0.0;
                $hasReservedStock = true;
                foreach ($requested as $row) {
                    $product = $products->get((int) $row['productId']);
                    if (! $product || ! $product->is_active || $product->isPriceOnRequest()) throw ValidationException::withMessages(['items' => 'Un produit du panier n’est plus commandable.']);
                    $quantity = (int) $row['quantity'];
                    $variant = null;
                    if ($product->variants->isNotEmpty()) {
                        $variantQuery = ProductVariant::where('product_id', $product->id)->lockForUpdate();
                        if (! empty($row['variantId'])) $variantQuery->whereKey((int) $row['variantId']);
                        else $variantQuery->where('size', trim((string) ($row['size'] ?? '')))->where('color', trim((string) ($row['color'] ?? '')));
                        $variant = $variantQuery->first();
                        if (! $variant) throw ValidationException::withMessages(['size' => __('The selected size and color are unavailable.')]);
                        if ($variant->stock < $quantity) throw ValidationException::withMessages([$stockErrorKey => "Stock insuffisant pour {$product->name}."]);
                        $variant->decrement('stock', $quantity);
                    } else {
                        if ($legacySingleProduct && $product->club_id === null && (int) $product->stock === 0) {
                            // Preserve the legacy global-catalog order endpoint. New cart checkout always uses items and requires tracked stock.
                            $hasReservedStock = false;
                        } else {
                            if ((int) $product->stock < $quantity) throw ValidationException::withMessages([$stockErrorKey => "Stock insuffisant pour {$product->name}."]);
                            $product->decrement('stock', $quantity);
                        }
                    }
                    $subtotal = round((float) $product->price * $quantity, 2);
                    $total += $subtotal;
                    $lines[] = ['product' => $product, 'variant' => $variant, 'quantity' => $quantity, 'subtotal' => $subtotal];
                }
                $first = $lines[0];
                $clubId = $first['product']->club_id;
                $clubName = $clubId ? DB::table('clubs')->where('id', $clubId)->value('name') : null;
                $order = ProductOrder::create([
                    'user_id' => $user->id, 'club_id' => $clubId, 'club_name_snapshot' => $clubName,
                    'order_number' => 'TT-'.strtoupper(Str::random(12)), 'idempotency_key' => $validated['idempotencyKey'] ?? null,
                    'product_id' => $first['product']->id, 'product_variant_id' => $first['variant']?->id,
                    'product_name_snapshot' => $first['product']->name, 'product_image_snapshot' => $first['product']->image_url,
                    'size' => $first['variant']?->size, 'color' => $first['variant']?->color,
                    'quantity' => collect($lines)->sum('quantity'), 'unit_price' => $first['product']->price, 'total_price' => round($total, 2),
                    'status' => 'PENDING', 'stock_reserved' => $hasReservedStock, 'notes' => $validated['notes'] ?? null,
                ] + $delivery->all());
                foreach ($lines as $line) $order->items()->create([
                    'product_id' => $line['product']->id, 'product_variant_id' => $line['variant']?->id,
                    'product_name_snapshot' => $line['product']->name, 'product_image_snapshot' => $line['product']->image_url,
                    'size_snapshot' => $line['variant']?->size, 'color_snapshot' => $line['variant']?->color,
                    'quantity' => $line['quantity'], 'unit_price' => $line['product']->price, 'total_price' => $line['subtotal'],
                ]);
                return $order;
            }, 3);
        } catch (\Illuminate\Database\QueryException $exception) {
            if (! empty($validated['idempotencyKey'])) {
                $existing = ProductOrder::with(['user', 'product.club', 'items'])->where('user_id', $user->id)->where('idempotency_key', $validated['idempotencyKey'])->first();
                if ($existing) return $this->successResponse($existing->toDto(), 'Order already created');
            }
            throw $exception;
        }
        return $this->successResponse($order->load(['user', 'product.club', 'items'])->toDto(), 'Order created successfully', 201);
    }

    public function updateStatus(Request $request, ClubScopeService $scope): JsonResponse
    {
        abort_unless($scope->isAdmin($request->user()) || $scope->isManager($request->user()), 403);
        $validated = $request->validate(['id' => 'required|exists:product_orders,id', 'status' => 'required|in:CONFIRMED,DELIVERED,CANCELLED,ACCEPTED,REJECTED']);
        $club = $scope->managedClub($request->user());
        abort_unless($scope->isAdmin($request->user()) || $club !== null, 403, 'Aucun club n’est affecté à ce compte.');
        $status = $validated['status'];
        $order = DB::transaction(function () use ($validated, $status, $request, $club): ProductOrder {
            $query = ProductOrder::with(['user', 'product.club', 'items'])->whereKey($validated['id']);
            if ($club) $query->where('club_id', $club->id);
            $order = $query->lockForUpdate()->firstOrFail();
            $previousStatus = $order->status;
            $allowed = match ($status) {
                'CONFIRMED' => in_array($order->status, ['PENDING'], true),
                'ACCEPTED' => in_array($order->status, ['PENDING', 'REJECTED', 'ACCEPTED'], true),
                'DELIVERED' => in_array($order->status, ['CONFIRMED', 'ACCEPTED'], true),
                'CANCELLED', 'REJECTED' => in_array($order->status, ['PENDING', 'CONFIRMED', 'ACCEPTED'], true),
                default => false,
            };
            if (! $allowed) throw ValidationException::withMessages(['status' => 'Cette transition de statut n’est pas autorisée.']);
            if ($status === 'ACCEPTED' && $order->status === 'REJECTED' && ! $order->stock_reserved) {
                if ($order->product_variant_id) {
                    $variant = ProductVariant::whereKey($order->product_variant_id)->lockForUpdate()->first();
                    if (! $variant || $variant->stock < $order->quantity) throw ValidationException::withMessages(['status' => 'Stock insuffisant pour accepter à nouveau cette commande.']);
                    $variant->decrement('stock', $order->quantity);
                } elseif ($order->product_id) {
                    $product = Product::whereKey($order->product_id)->lockForUpdate()->first();
                    if (! $product || $product->stock < $order->quantity) throw ValidationException::withMessages(['status' => 'Stock insuffisant pour accepter à nouveau cette commande.']);
                    $product->decrement('stock', $order->quantity);
                }
                $order->stock_reserved = true;
            }
            if (in_array($status, ['CANCELLED', 'REJECTED'], true) && $order->stock_reserved) {
                foreach ($order->items as $item) {
                    if ($item->product_variant_id) ProductVariant::whereKey($item->product_variant_id)->lockForUpdate()->increment('stock', $item->quantity);
                    elseif ($item->product_id) Product::whereKey($item->product_id)->lockForUpdate()->increment('stock', $item->quantity);
                }
                $order->stock_reserved = false;
                $order->cancelled_at = now();
                $order->cancelled_by_user_id = $request->user()->id;
            }
            if (in_array($status, ['CONFIRMED', 'ACCEPTED'], true)) { $order->confirmed_at = now(); $order->confirmed_by_user_id = $request->user()->id; }
            if ($status === 'DELIVERED') { $order->delivered_at = now(); $order->delivered_by_user_id = $request->user()->id; }
            $order->status = $status;
            $order->save();
            if (in_array($status, ['CONFIRMED', 'ACCEPTED'], true) && $previousStatus !== $status) $this->notifyOrderAccepted($order, $status === 'ACCEPTED');
            return $order;
        }, 3);
        return $this->successResponse($order->load(['user', 'product.club', 'items'])->toDto(), 'Order status updated successfully');
    }

    public function pay(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate(['id' => 'required|exists:product_orders,id', 'deliveryFullName' => 'required|string|max:100', 'deliveryPhone' => 'required|string|max:30', 'deliveryCity' => 'required|string|max:100', 'deliveryAddress' => 'required|string|max:255', 'deliveryDetails' => 'nullable|string|max:500']);
        $order = ProductOrder::with(['user', 'product'])->findOrFail($validated['id']);
        abort_unless((int) $order->user_id === (int) $user->id, 403);
        if ($order->payment_status === 'PAID') return $this->errorResponse('Order already paid', 422);
        if (! in_array($order->status, ['ACCEPTED', 'CONFIRMED'], true)) return $this->errorResponse('Order is not ready for payment', 422);
        $order->update(['payment_status' => 'PAID', 'paid_at' => now(), 'delivery_full_name' => trim($validated['deliveryFullName']), 'delivery_phone' => trim($validated['deliveryPhone']), 'delivery_city' => trim($validated['deliveryCity']), 'delivery_address' => trim($validated['deliveryAddress']), 'delivery_details' => trim((string) ($validated['deliveryDetails'] ?? '')) ?: null]);
        return $this->successResponse($order->fresh()->load(['user', 'product'])->toDto(), 'Order paid successfully');
    }

    public function managerSummary(Request $request, ClubScopeService $scope): JsonResponse
    {
        $club = $scope->managedClub($request->user());
        abort_unless($club, 403);
        $orders = ProductOrder::where('club_id', $club->id);
        return $this->successResponse([
            'pendingOrders' => (clone $orders)->where('status', 'PENDING')->count(),
            'confirmedOrders' => (clone $orders)->whereIn('status', ['CONFIRMED', 'ACCEPTED'])->count(),
            'deliveredOrders' => (clone $orders)->where('status', 'DELIVERED')->count(),
            'totalOrders' => (clone $orders)->count(),
            'confirmedAmount' => (float) (clone $orders)->whereIn('status', ['CONFIRMED', 'ACCEPTED', 'DELIVERED'])->sum('total_price'),
            'activeProducts' => Product::where('club_id', $club->id)->where('is_active', true)->count(),
            'outOfStockProducts' => Product::where('club_id', $club->id)->where('is_active', true)->where('stock', 0)->whereDoesntHave('variants', fn (Builder $q) => $q->where('stock', '>', 0))->count(),
        ], 'Shop summary retrieved successfully');
    }

    private function notifyOrderAccepted(ProductOrder $order, bool $legacy = false): void
    {
        Notification::create(['user_id' => $order->user_id, 'title' => $legacy ? 'Commande acceptée' : 'Commande confirmée', 'message' => $legacy ? "Votre commande a été acceptée avec succès par l'administrateur." : 'Votre commande a été confirmée par le club.', 'type' => 'ORDER_ACCEPTED', 'data' => ['orderId' => (string) $order->id, 'productName' => $order->product_name_snapshot, 'quantity' => (int) $order->quantity, 'totalPrice' => (float) $order->total_price]]);
    }
}
