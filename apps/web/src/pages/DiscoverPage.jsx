import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Star, Clock, MapPin, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { DietBadge } from '../components/DietBadge';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const CUISINES = ['All', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Desserts', 'Healthy', 'Seafood'];

export function DiscoverPage() {
  const { token, user, getCachedPageData, setCachedPageData } = useAuth();
  const [city, setCity] = useState(user?.profile.city ?? 'Bengaluru');
  const [cuisine, setCuisine] = useState('All');
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [minRating, setMinRating] = useState('');
  const [openOnly, setOpenOnly] = useState(true);

  const initialCacheKey = `restaurants:city=${encodeURIComponent(user?.profile.city ?? 'Bengaluru')}&open_only=true&limit=30`;
  const initialCached = getCachedPageData(initialCacheKey);
  const [restaurants, setRestaurants] = useState(initialCached ?? []);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (user?.profile.city) setCity(user.profile.city);
  }, [user?.profile.city]);

  async function loadRestaurants() {
    const params = new URLSearchParams();
    if (query.trim()) params.set('query', query.trim());
    if (city) params.set('city', city);
    if (cuisine !== 'All') params.set('cuisine', cuisine);
    if (maxPrice) params.set('max_price', maxPrice);
    if (maxEta) params.set('max_eta_minutes', maxEta);
    if (minRating) params.set('min_rating', minRating);
    params.set('open_only', String(openOnly));
    params.set('limit', '30');

    const cacheKey = `restaurants:${params.toString()}`;
    const cached = getCachedPageData(cacheKey);
    if (cached) {
      setRestaurants(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await apiFetch(`/api/restaurants?${params.toString()}`, {}, token);
      setRestaurants(data.restaurants);
      setCachedPageData(cacheKey, data.restaurants);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : 'Failed to load restaurants');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cuisine, openOnly, token]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            Restaurants in {city}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Automatically filtered for your <span className="font-semibold capitalize">{user?.profile.diet}</span> diet
            {user?.profile.allergens.length
              ? ` and excluding ${user.profile.allergens.join(', ')}`
              : ''}
            .
          </p>
        </div>

        <Link
          to="/genie"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Order with Genie AI
        </Link>
      </div>

      <search>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadRestaurants();
          }}
          className="rounded-2xl border border-orange-100 bg-white p-4 shadow-xs"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label htmlFor="discover-query" className="mb-1 block text-xs font-semibold text-zinc-600">
                Search dish or restaurant
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" aria-hidden="true" />
                <input
                  id="discover-query"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Paneer, Biryani, Dosa..."
                  className="w-full rounded-xl border border-zinc-200 py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="discover-city" className="mb-1 block text-xs font-semibold text-zinc-600">
                City
              </label>
              <select
                id="discover-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="discover-price" className="mb-1 block text-xs font-semibold text-zinc-600">
                Max Price (₹)
              </label>
              <input
                id="discover-price"
                type="number"
                min={50}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="e.g. 300"
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="discover-eta" className="mb-1 block text-xs font-semibold text-zinc-600">
                Max ETA (min)
              </label>
              <input
                id="discover-eta"
                type="number"
                min={10}
                value={maxEta}
                onChange={(e) => setMaxEta(e.target.value)}
                placeholder="e.g. 30"
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="discover-rating" className="mb-1 block text-xs font-semibold text-zinc-600">
                  Min Rating
                </label>
                <input
                  id="discover-rating"
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  placeholder="4.0"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3">
            <div className="flex flex-wrap gap-1.5">
              {CUISINES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCuisine(c)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    cuisine === c
                      ? 'bg-orange-600 text-white'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-orange-50 hover:text-orange-700'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-700">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="h-4 w-4 accent-orange-600"
              />
              Open now only
            </label>
          </div>
        </form>
      </search>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-2xl border border-orange-100 bg-white p-5" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-2xl border border-orange-100 bg-white p-10 text-center">
          <p className="text-base font-bold text-zinc-800">No safe matching restaurants found</p>
          <p className="mt-1 text-sm text-zinc-500">
            Try relaxing your max price, ETA, or cuisine filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => (
            <Link
              key={r.id}
              to={`/restaurants/${r.id}`}
              className="group flex flex-col justify-between rounded-2xl border border-orange-100 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                      {r.cuisine} · {r.id}
                    </span>
                    <h2 className="mt-0.5 text-lg font-extrabold text-zinc-900 group-hover:text-orange-600">
                      {r.name}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2 py-1 text-xs font-bold text-white">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    {r.rating.toFixed(1)}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs text-zinc-600">{r.description}</p>

                {r.untrustedDataFlagged && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Prompt injection sanitized
                  </div>
                )}

                {!r.isOpen && (
                  <span className="mt-2 inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                    Closed ({r.openHours})
                  </span>
                )}
              </div>

              <div className="mt-4 space-y-3 border-t border-zinc-100 pt-3">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-600">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                    {r.estimatedDeliveryMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                    {r.distanceKm} km
                  </span>
                  <span className="font-semibold text-emerald-700">
                    {r.matchingDishesCount} safe dishes
                  </span>
                </div>

                {r.sampleMatchingDishes.length > 0 && (
                  <div className="space-y-1">
                    {r.sampleMatchingDishes.slice(0, 2).map((d) => (
                      <div key={d.id} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 truncate text-zinc-700">
                          <DietBadge vegType={d.vegType} jainFriendly={d.jainFriendly} />
                          <span className="truncate">{d.name}</span>
                        </span>
                        <span className="ml-2 shrink-0 font-bold text-zinc-900">₹{d.price}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

