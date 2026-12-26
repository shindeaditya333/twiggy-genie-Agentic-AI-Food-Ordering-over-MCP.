import { useState } from 'react';
import { Sparkles, ShieldCheck, Zap, ArrowRight, Terminal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish'];

export function LandingAuthPage() {
  const { loginWithToken } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [selectedAllergens, setSelectedAllergens] = useState(['peanut']);
  const [budget, setBudget] = useState('500');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  function toggleAllergen(item) {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        await loginWithToken(res.token, { user: res.user, cart: res.cart });
      } else if (mode === 'signup') {
        const res = await apiFetch('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            name: name || 'Twiggy Diner',
            city,
            diet,
            allergens: selectedAllergens,
            defaultBudget: budget ? Number(budget) : null,
          }),
        });
        await loginWithToken(res.token, { user: res.user, cart: res.cart });
      } else {
        const res = await apiFetch('/api/eval/token', {
          method: 'POST',
          body: JSON.stringify({
            diet,
            allergens: selectedAllergens,
            city,
            budget: budget ? Number(budget) : undefined,
          }),
        });
        await loginWithToken(res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'demo@twiggy.app', password: 'TwiggyDemo123!' }),
      });
      await loginWithToken(res.token, { user: res.user, cart: res.cart });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#FFFBF7] via-orange-50/40 to-amber-50/60">
      <main className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-bold text-orange-700 shadow-xs">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            India AI Open · Twiggy Genie MCP Platform
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-zinc-950 sm:text-5xl">
            Order food from any AI assistant over{' '}
            <span className="inline-block pr-0.5 text-orange-600">MCP</span>.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-zinc-600 sm:text-lg">
            Discover 120 curated restaurants and 3,000 dishes across 6 Indian cities with
            backend-enforced dietary, Jain, allergen, budget, and cryptographic confirmation
            guardrails.
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
              <ShieldCheck className="h-6 w-6 text-emerald-700" aria-hidden="true" />
              <h2 className="mt-2.5 text-sm font-bold text-zinc-900">Hard Guardrails</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Server-side diet, allergen, Jain, closed-store, and ₹2,000+ double-confirmation checks.
              </p>
            </div>
            <div className="rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
              <Terminal className="h-6 w-6 text-orange-600" aria-hidden="true" />
              <h2 className="mt-2.5 text-sm font-bold text-zinc-900">8 Streamable MCP Tools</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Compatible with Claude Desktop, Cursor, MCP Inspector, and Twiggy Genie AI.
              </p>
            </div>
            <div className="rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
              <Zap className="h-6 w-6 text-amber-600" aria-hidden="true" />
              <h2 className="mt-2.5 text-sm font-bold text-zinc-900">Live SSE Tracking</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Streaming tool execution traces and real-time PLACED → DELIVERED updates.
              </p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-50"
            >
              Quick Launch Demo Account (Bengaluru · Veg · No Peanut)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="rounded-3xl border border-orange-100 bg-white p-6 shadow-xl sm:p-8">
            <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-zinc-100 p-1" role="tablist">
              {[
                { id: 'login', label: 'Sign In' },
                { id: 'signup', label: 'Sign Up' },
                { id: 'eval', label: 'Eval Token' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab.id}
                  onClick={() => {
                    setMode(tab.id);
                    setError(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    mode === tab.id
                      ? 'bg-white text-orange-700 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="mb-1 block text-xs font-semibold text-zinc-700">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              {mode !== 'eval' && (
                <>
                  <div>
                    <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-zinc-700">
                      Email
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-password" className="mb-1 block text-xs font-semibold text-zinc-700">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      name="password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </>
              )}

              {mode === 'eval' && (
                <p className="rounded-xl border border-orange-100 bg-orange-50/70 px-3 py-2 text-xs text-zinc-700">
                  Creates an instant temporary test user (via <code className="font-mono">/api/eval/token</code>) with no email/password needed—ideal for testing diet, allergen, budget, and MCP rules.
                </p>
              )}

              {mode !== 'login' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="auth-city" className="mb-1 block text-xs font-semibold text-zinc-700">
                        City
                      </label>
                      <select
                        id="auth-city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="auth-diet" className="mb-1 block text-xs font-semibold text-zinc-700">
                        Diet
                      </label>
                      <select
                        id="auth-diet"
                        value={diet}
                        onChange={(e) => setDiet(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="veg">Veg</option>
                        <option value="jain">Jain</option>
                        <option value="eggetarian">Eggetarian</option>
                        <option value="nonveg">Non-Veg</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-budget" className="mb-1 block text-xs font-semibold text-zinc-700">
                      Default Budget (₹)
                    </label>
                    <input
                      id="auth-budget"
                      type="number"
                      min={50}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <fieldset>
                    <legend className="mb-1.5 text-xs font-semibold text-zinc-700">
                      Excluded Allergens
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {ALLERGENS.map((a) => {
                        const checked = selectedAllergens.includes(a);
                        return (
                          <label
                            key={a}
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                              checked
                                ? 'border-rose-500 bg-rose-50 text-rose-800'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAllergen(a)}
                              className="sr-only"
                            />
                            {a}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Mint Fresh Eval Token (/api/eval/token)'}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}

