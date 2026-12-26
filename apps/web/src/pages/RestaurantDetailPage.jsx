import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Star, Clock, MapPin, Plus, ShieldAlert, Ban } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { DietBadge, SpiceIndicator } from '../components/DietBadge';

export function RestaurantDetailPage() {
  const { id } = useParams();
  const { token, setCartDirect, getCachedPageData, setCachedPageData } = useAuth();
  const [showIncompatible, setShowIncompatible] = useState(true);
  const cacheKey = `menu:${id ?? ''}:${showIncompatible}`;
  const cachedMenu = getCachedPageData(cacheKey);
  const [data, setData] = useState(cachedMenu ?? null);
  const [loading, setLoading] = useState(!cachedMenu);
  const [error, setError] = useState(null);
  const [actionMsg, setActionMsg] = useState(null);
  const [addingId, setAddingId] = useState(null);

  useEffect(() => {
    if (!id) return;
    const cached = getCachedPageData(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiFetch(
      `/api/restaurants/${id}/menu?include_incompatible=${showIncompatible}`,
      {},
      token
    )
      .then((res) => {
        setData(res);
        setCachedPageData(cacheKey, res);
      })
      .catch((err) => {
        if (!cached) {
          setError(err instanceof Error ? err.message : 'Failed to load menu');
        }
      })
      .finally(() => setLoading(false));
  }, [id, token, showIncompatible, cacheKey, getCachedPageData, setCachedPageData]);

  async function handleAdd(dishId, clearExisting = false) {
    if (!token) return;
    setAddingId(dishId);
    setActionMsg(null);
    try {
      const updated = await apiFetch(
        '/api/cart/items',
        {
          method: 'POST',
          body: JSON.stringify({
            dish_id: dishId,
            quantity: 1,
            mode: 'add',
            clear_existing: clearExisting,
          }),
        },
        token
      );
      setCartDirect(updated);
      setActionMsg({ type: 'ok', text: 'Added to cart!' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add dish';
      setActionMsg({ type: 'err', text: msg });
    } finally {
      setAddingId(null);
    }
  }

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-white p-6" />;
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <p className="font-bold">Could not load restaurant</p>
        <p className="mt-1 text-sm">{error}</p>
        <Link to="/" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-orange-700">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Discover
        </Link>
      </div>
    );
  }

  const { restaurant, dishes } = data;

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-600 hover:text-orange-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All restaurants
      </Link>

      <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              {restaurant.cuisine} · {restaurant.city} · {restaurant.id}
            </span>
            <h1 className="mt-1 text-2xl font-extrabold text-zinc-950 sm:text-3xl">
              {restaurant.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-zinc-600">{restaurant.description}</p>
            {restaurant.untrustedDataFlagged && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Untrusted prompt injection in merchant description neutralized
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-sm font-bold text-white">
              <Star className="h-4 w-4 fill-current" aria-hidden="true" />
              {restaurant.rating.toFixed(1)}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                restaurant.isOpen
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-rose-100 text-rose-900'
              }`}
            >
              {restaurant.isOpen ? `Open · ${restaurant.openHours}` : `Closed · ${restaurant.openHours}`}
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-100 pt-4 text-xs font-medium text-zinc-600">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              {restaurant.distanceKm} km away ({restaurant.travelMinutes} min travel)
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-4 w-4 text-orange-600" aria-hidden="true" />
              Prep + travel ETA shown per dish
            </span>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-zinc-700">
            <input
              type="checkbox"
              checked={showIncompatible}
              onChange={(e) => setShowIncompatible(e.target.checked)}
              className="h-4 w-4 accent-orange-600"
            />
            Show restricted items (locked)
          </label>
        </div>
      </section>

      {actionMsg && (
        <div
          role={actionMsg.type === 'err' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm font-medium ${
            actionMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{actionMsg.text}</span>
          {actionMsg.text.includes('clear_existing') && (
            <button
              type="button"
              onClick={() => {
                const match = dishes.find((d) => d.compatible !== false);
                if (match) void handleAdd(match.id, true);
              }}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white"
            >
              Switch Restaurant & Replace Cart
            </button>
          )}
        </div>
      )}

      <section aria-label="Menu" className="space-y-3">
        <h2 className="text-lg font-extrabold text-zinc-900">Menu ({dishes.length} dishes)</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {dishes.map((dish) => {
            const blocked = dish.compatible === false || !restaurant.isOpen;
            return (
              <div
                key={dish.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  blocked
                    ? 'border-zinc-200 bg-zinc-50/80 opacity-80'
                    : 'border-orange-100 bg-white shadow-xs'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <DietBadge vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
                        <span className="font-mono text-[11px] text-zinc-400">{dish.id}</span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-zinc-900">{dish.name}</h3>
                    </div>
                    <span className="text-base font-extrabold text-zinc-900">₹{dish.price}</span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <SpiceIndicator level={dish.spiceLevel} />
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {dish.estimatedDeliveryMinutes ?? dish.prepMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      ★ {dish.rating.toFixed(1)}
                    </span>
                  </div>

                  {dish.allergens.length > 0 && (
                    <p className="mt-2 text-xs text-zinc-500">
                      Allergens: <span className="font-semibold">{dish.allergens.join(', ')}</span>
                    </p>
                  )}

                  {dish.incompatibleReason && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-100/70 px-2.5 py-1.5 text-xs font-medium text-rose-900">
                      <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {dish.incompatibleReason}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={blocked || addingId === dish.id}
                    onClick={() => handleAdd(dish.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {!restaurant.isOpen
                      ? 'Restaurant Closed'
                      : dish.compatible === false
                        ? 'Blocked by Guardrail'
                        : addingId === dish.id
                          ? 'Adding...'
                          : 'Add to Cart'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

