import { useEffect, useState } from 'react';
import { UserCog, Terminal, Copy, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish'];

export function ProfilePage() {
  const { user, token, setUserDirect, refreshCart } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [diet, setDiet] = useState(user?.profile.diet ?? 'veg');
  const [allergens, setAllergens] = useState(user?.profile.allergens ?? []);
  const [city, setCity] = useState(user?.profile.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.profile.address ?? '');
  const [defaultBudget, setDefaultBudget] = useState(
    user?.profile.defaultBudget ? String(user.profile.defaultBudget) : ''
  );
  const [spicePreference, setSpicePreference] = useState(
    user?.profile.spicePreference !== null && user?.profile.spicePreference !== undefined
      ? String(user.profile.spicePreference)
      : ''
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setDiet(user.profile.diet);
    setAllergens(user.profile.allergens);
    setCity(user.profile.city);
    setAddress(user.profile.address);
    setDefaultBudget(user.profile.defaultBudget ? String(user.profile.defaultBudget) : '');
    setSpicePreference(
      user.profile.spicePreference !== null ? String(user.profile.spicePreference) : ''
    );
  }, [user]);

  function toggleAllergen(item) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setMessage(null);
    try {
      const updatedUser = await apiFetch(
        '/api/profile',
        {
          method: 'PUT',
          body: JSON.stringify({
            name,
            diet,
            allergens,
            city,
            address,
            defaultBudget: defaultBudget ? Number(defaultBudget) : null,
            spicePreference: spicePreference !== '' ? Number(spicePreference) : null,
          }),
        },
        token
      );
      setUserDirect(updatedUser);
      void refreshCart();
      setMessage('Profile & dietary guardrails updated.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  const mcpEndpointUrl = `${window.location.origin}/mcp`;
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpEndpointUrl,
          headers: {
            Authorization: `Bearer ${token ?? '<YOUR_JWT_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2
  );

  async function copyConfig() {
    await navigator.clipboard.writeText(mcpConfigSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-4">
          <UserCog className="h-5 w-5 text-orange-600" aria-hidden="true" />
          <h1 className="text-lg font-extrabold text-zinc-900">
            Dietary Profile & Guardrails
          </h1>
        </div>

        {message && (
          <div role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
            {message}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label htmlFor="prof-name" className="mb-1 block text-xs font-semibold text-zinc-700">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-diet" className="mb-1 block text-xs font-semibold text-zinc-700">
                Dietary Classification
              </label>
              <select
                id="prof-diet"
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="veg">Veg</option>
                <option value="jain">Jain (jain_friendly only)</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label htmlFor="prof-city" className="mb-1 block text-xs font-semibold text-zinc-700">
                City
              </label>
              <select
                id="prof-city"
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
          </div>

          <div>
            <label htmlFor="prof-address" className="mb-1 block text-xs font-semibold text-zinc-700">
              Delivery Address
            </label>
            <textarea
              id="prof-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-budget" className="mb-1 block text-xs font-semibold text-zinc-700">
                Default Budget (₹)
              </label>
              <input
                id="prof-budget"
                type="number"
                min={50}
                value={defaultBudget}
                onChange={(e) => setDefaultBudget(e.target.value)}
                placeholder="No limit"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-spice" className="mb-1 block text-xs font-semibold text-zinc-700">
                Preferred Spice (0–5)
              </label>
              <input
                id="prof-spice"
                type="number"
                min={0}
                max={5}
                value={spicePreference}
                onChange={(e) => setSpicePreference(e.target.value)}
                placeholder="0-5"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-zinc-700">
              Strictly Blocked Allergens
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const checked = allergens.includes(a);
                return (
                  <label
                    key={a}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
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

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Guardrail Preferences'}
          </button>
        </form>
      </section>

      <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-orange-600" aria-hidden="true" />
            <h2 className="text-lg font-extrabold text-zinc-900">Connect External AI Clients</h2>
          </div>
          <button
            type="button"
            onClick={copyConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
        </div>

        <p className="mt-4 text-sm text-zinc-600">
          Use this Streamable HTTP MCP configuration in <strong>Cursor</strong>,{' '}
          <strong>Claude Desktop</strong>, or <strong>MCP Inspector</strong> to order directly on
          behalf of your authenticated profile:
        </p>

        <pre className="mt-3 overflow-x-auto rounded-2xl bg-zinc-950 p-4 font-mono text-xs text-emerald-300">
          {mcpConfigSnippet}
        </pre>

        <div className="mt-5 space-y-2 rounded-2xl bg-orange-50/70 p-4 text-xs text-zinc-700">
          <p className="font-bold text-zinc-900">8 Exposed MCP Tools</p>
          <p className="font-mono text-[11px] text-orange-900">
            search_restaurants · get_menu · add_to_cart · view_cart · preview_order · place_order ·
            track_order · cancel_order
          </p>
          <p className="text-zinc-600">
            Every tool call derives user identity exclusively from your verified Bearer JWT and
            enforces atomic confirmation tokens before placing orders.
          </p>
        </div>
      </section>
    </div>
  );
}

