import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, ShieldCheck, AlertTriangle, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { DietBadge } from './DietBadge';

export function CartSidebar({ onOpenPreview }) {
  const { token, cart, setCartDirect, user } = useAuth();
  const [busyDishId, setBusyDishId] = useState(null);
  const [error, setError] = useState(null);

  async function updateQty(dishId, nextQty) {
    if (!token) return;
    setBusyDishId(dishId);
    setError(null);
    try {
      const updated = await apiFetch(
        '/api/cart/items',
        {
          method: 'POST',
          body: JSON.stringify({ dish_id: dishId, quantity: nextQty, mode: 'set' }),
        },
        token
      );
      setCartDirect(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    } finally {
      setBusyDishId(null);
    }
  }

  async function handleClear() {
    if (!token) return;
    setError(null);
    try {
      const cleared = await apiFetch('/api/cart', { method: 'DELETE' }, token);
      setCartDirect(cleared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cart');
    }
  }

  return (
    <aside
      aria-label="Live Shopping Cart"
      className="flex h-full flex-col rounded-2xl border border-orange-100 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-orange-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-zinc-900">Your Cart</h2>
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-zinc-800">Your cart is empty</p>
          <p className="mt-1 max-w-[220px] text-xs text-zinc-500">
            Browse restaurants or ask Twiggy Genie to build a meal matching your constraints.
          </p>
        </div>
      ) : (
        <>
          {cart.restaurant && (
            <div className="mt-3 rounded-xl bg-orange-50/70 px-3 py-2.5">
              <p className="text-xs font-medium text-orange-700">Ordering from</p>
              <p className="text-sm font-bold text-zinc-900">{cart.restaurant.name}</p>
              <div className="mt-1 flex items-center gap-2 text-xs text-zinc-600">
                <span>{cart.restaurant.cuisine}</span>
                {cart.estimatedDeliveryMinutes && (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {cart.estimatedDeliveryMinutes} min ETA
                  </span>
                )}
              </div>
            </div>
          )}

          <ul className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
            {cart.items.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-zinc-100 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <DietBadge vegType={item.vegType} jainFriendly={item.jainFriendly} />
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-zinc-900">{item.name}</p>
                  <p className="text-xs text-zinc-500">₹{item.unitPrice} each</p>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <div className="inline-flex items-center rounded-lg border border-orange-200 bg-orange-50/50">
                    <button
                      type="button"
                      disabled={busyDishId === item.dishId}
                      onClick={() => updateQty(item.dishId, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      className="flex h-7 w-7 items-center justify-center text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[24px] text-center text-xs font-bold text-zinc-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busyDishId === item.dishId}
                      onClick={() => updateQty(item.dishId, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="flex h-7 w-7 items-center justify-center text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <span className="text-xs font-bold text-zinc-900">₹{item.lineTotal}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-2 border-t border-zinc-100 pt-4 text-sm">
            <div className="flex justify-between text-zinc-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-zinc-600">
              <span>Delivery & Taxes</span>
              <span className="font-medium text-emerald-700">Free / Included</span>
            </div>
            <div className="flex justify-between border-t border-zinc-100 pt-2 text-base font-extrabold text-zinc-900">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                Verified {user?.profile.diet} & allergen-safe
                {user?.profile.allergens.length
                  ? ` (no ${user.profile.allergens.join(', ')})`
                  : ''}
              </span>
            </div>

            {cart.requiresHighValueConfirmation && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>Order exceeds ₹2,000. Explicit high-value confirmation required at checkout.</span>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPreview}
              className="mt-2 w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700"
            >
              Preview & Confirm Order · ₹{cart.total}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}

