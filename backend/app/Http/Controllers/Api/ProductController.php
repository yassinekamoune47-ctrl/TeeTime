<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Services\LeCercleService;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ProductController extends Controller
{
    use ApiResponseTrait;

    public function index(Request $request): JsonResponse
    {
        $query = Product::with(['variants', 'club'])->where('is_active', true)->latest();

        if ($request->filled('category')) {
            $query->where('category', $request->input('category'));
        }

        if ($request->filled('search')) {
            $term = $request->input('search');
            $query->where(function ($q) use ($term) {
                $q->where('name', 'like', "%{$term}%")
                  ->orWhere('description', 'like', "%{$term}%");
            });
        }

        if ($request->boolean('featured')) {
            $query->limit(4);
        }

        $products = $query->get()->map(fn (Product $product) => $product->toDto())->values()->all();

        return $this->successResponse($products, 'Products retrieved successfully');
    }

    public function manage(Request $request, ClubScopeService $scope): JsonResponse
    {
        abort_unless($scope->isAdmin($request->user()) || $scope->isManager($request->user()), 403);
        $query = Product::with(['variants', 'club'])->latest();
        $club = $scope->managedClub($request->user());
        abort_unless($scope->isAdmin($request->user()) || $club !== null, 403, 'Aucun club n’est affecté à ce compte.');
        if ($club) $query->where('club_id', $club->id);
        $products = $query->get()->map(fn (Product $product) => $product->toDto())->values()->all();

        return $this->successResponse($products, 'Products retrieved successfully');
    }

    public function show(int $id): JsonResponse
    {
        $product = Product::with(['variants', 'club'])->where('is_active', true)->findOrFail($id);

        return $this->successResponse($product->toDto());
    }

    public function store(Request $request, ClubScopeService $scope): JsonResponse
    {
        abort_unless($scope->isAdmin($request->user()) || $scope->isManager($request->user()), 403);
        $validated = $this->validateProduct($request);
        $club = $scope->managedClub($request->user());
        abort_unless($scope->isAdmin($request->user()) || $club !== null, 403, 'Aucun club n’est affecté à ce compte.');
        if ($scope->isAdmin($request->user()) && $request->filled('clubId')) $club = \App\Models\Club::findOrFail($request->input('clubId'));

        $attributes = [
            'name' => $validated['name'],
            'club_id' => $club?->id,
            'description' => $validated['description'] ?? null,
            'category' => $validated['category'] ?? 'ACCESSORIES',
            'price' => $validated['price'] ?? null,
            'stock' => (int) ($validated['stock'] ?? 0),
            'image_url' => $this->storeImage($request),
            'is_active' => $request->boolean('isActive', true),
        ];
        $product = DB::transaction(function () use ($attributes) {
            $product = Product::create($attributes);
            if ($product->is_active) {
                app(LeCercleService::class)->announce('NEW_PRODUCT', $product->id, $product->name);
            }

            return $product;
        }, 3);

        return $this->successResponse($product->load(['variants', 'club'])->toDto(), 'Product created successfully', 201);
    }

    public function update(Request $request, string $id, ClubScopeService $scope): JsonResponse
    {
        abort_unless($scope->isAdmin($request->user()) || $scope->isManager($request->user()), 403);
        $existingProduct = Product::findOrFail($id);
        $scope->assertClubAccessible($request->user(), $existingProduct->club_id);
        $validated = $this->validateProduct($request, true);

        $data = [
            'name' => $validated['name'] ?? null,
            'description' => $validated['description'] ?? null,
            'category' => $validated['category'] ?? null,
        ];
        $data = array_filter($data, fn ($value) => $value !== null);
        if (array_key_exists('price', $validated)) {
            $data['price'] = $validated['price'];
        }
        if (array_key_exists('stock', $validated)) $data['stock'] = (int) $validated['stock'];

        $image = $this->storeImage($request);
        if ($image !== null) {
            $data['image_url'] = $image;
        }

        if ($request->has('isActive')) {
            $data['is_active'] = $request->boolean('isActive');
        }

        [$product, $previousImage] = DB::transaction(function () use ($id, $data) {
            $product = Product::whereKey($id)->lockForUpdate()->firstOrFail();
            $previousImage = $product->image_url;
            $wasActive = $product->is_active;
            $product->update($data);
            if (! $wasActive && $product->is_active) {
                app(LeCercleService::class)->announce('NEW_PRODUCT', $product->id, $product->name);
            }

            return [$product, $previousImage];
        }, 3);

        if (isset($data['image_url']) && $data['image_url'] !== $previousImage) {
            $this->deleteManagedImage($previousImage);
        }

        return $this->successResponse($product->fresh()->load('variants')->toDto(), 'Product updated successfully');
    }

    public function updateVariants(Request $request, string $id, ClubScopeService $scope): JsonResponse
    {
        if (! $scope->isAdmin($request->user()) && ! $scope->isManager($request->user())) {
            return $this->errorResponse('Unauthorized', 403);
        }

        $product = Product::findOrFail($id);
        $scope->assertClubAccessible($request->user(), $product->club_id);

        $validated = $request->validate([
            'variants' => 'present|array',
            'variants.*.size' => 'required|string|max:20',
            'variants.*.color' => 'required|string|max:40',
            'variants.*.stock' => 'required|integer|min:0',
        ]);

        $rows = collect($validated['variants'])->map(fn (array $row) => [
            'size' => trim((string) $row['size']),
            'color' => trim((string) $row['color']),
            'stock' => (int) $row['stock'],
        ]);

        if ($rows->contains(fn (array $row) => $row['size'] === '' || $row['color'] === '')) {
            return $this->errorResponse('Variant size and color are required', 422);
        }

        $keys = $rows->map(fn (array $row) => mb_strtolower($row['size'].'|'.$row['color']));

        if ($keys->duplicates()->isNotEmpty()) {
            return $this->errorResponse('Duplicate size and color combinations', 422);
        }

        DB::transaction(function () use ($product, $rows) {
            $product = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $existing = $product->variants()->lockForUpdate()->get()->keyBy(
                fn (ProductVariant $variant) => mb_strtolower($variant->size.'|'.$variant->color),
            );
            $keptIds = [];

            foreach ($rows as $row) {
                $variant = $existing->get(mb_strtolower($row['size'].'|'.$row['color']));

                if ($variant) {
                    $variant->update([
                        'size' => $row['size'],
                        'color' => $row['color'],
                        'stock' => $row['stock'],
                    ]);
                } else {
                    $variant = $product->variants()->create($row);
                }

                $keptIds[] = $variant->id;
            }

            $removedIds = $existing->pluck('id')->diff($keptIds);
            if (DB::table('product_orders')->whereIn('product_variant_id', $removedIds)->exists()
                || DB::table('product_order_items')->whereIn('product_variant_id', $removedIds)->exists()) {
                abort(409, 'Une variante retirée est liée à des commandes conservées.');
            }
            $product->variants()->whereIn('id', $removedIds)->delete();
        }, 3);

        return $this->successResponse(
            $product->fresh()->load('variants')->toDto(),
            'Variants updated successfully',
        );
    }

    public function destroy(Request $request, string $id, ClubScopeService $scope): JsonResponse
    {
        abort_unless(($scope->isAdmin($request->user()) || $scope->isManager($request->user())) && $request->user()->status === 'ACTIVE', 403);
        $scope->assertClubAccessible($request->user(), Product::findOrFail($id)->club_id);

        DB::transaction(function () use ($id) {
            $product = Product::whereKey($id)->lockForUpdate()->firstOrFail();
            $variantIds = $product->variants()->lockForUpdate()->pluck('id');
            if (DB::table('product_orders')->where('product_id', $id)->exists()
                || DB::table('product_orders')->whereIn('product_variant_id', $variantIds)->exists()
                || DB::table('product_order_items')->where('product_id', $id)->exists()
                || DB::table('product_order_items')->whereIn('product_variant_id', $variantIds)->exists()) {
                abort(409, 'Ce produit est lié à des commandes conservées. Sa suppression est bloquée.');
            }
            $product->delete();
        }, 3);

        return $this->successResponse(null, 'Product deleted successfully');
    }

    private function validateProduct(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes|required' : 'required';

        return $request->validate([
            'name' => "{$required}|string|max:255",
            'description' => 'nullable|string',
            'category' => 'nullable|string|max:50',
            'price' => $partial ? 'sometimes|nullable|numeric|min:0' : 'nullable|numeric|min:0',
            'stock' => $partial ? 'sometimes|integer|min:0' : 'nullable|integer|min:0',
            'image' => 'nullable|image|max:5120',
            'imageUrl' => 'nullable|string|max:2048',
        ]);
    }

    private function storeImage(Request $request): ?string
    {
        if ($request->hasFile('image')) {
            $path = $request->file('image')->store('products', 'public');

            return '/storage/' . $path;
        }

        if ($request->filled('imageUrl')) {
            return $request->input('imageUrl');
        }

        return null;
    }

    private function deleteManagedImage(?string $url): void
    {
        if (! $url || ! str_starts_with($url, '/storage/products/')) {
            return;
        }

        Storage::disk('public')->delete(str_replace('/storage/', '', $url));
    }

    private function isAdmin(Request $request): bool
    {
        $user = $request->user();

        return $user?->isAdmin() === true;
    }
}
