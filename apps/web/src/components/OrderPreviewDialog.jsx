import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Clock, AlertTriangle, X, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export function OrderPreviewDialog({ open, onClose }) {
  const dialogRef = useRef(null);
  const { token, refreshCart, user } = useAuth();
  const navigate = useNavigate();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState(null);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [address, setAddress] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !token) return;
    setError(null);
    setHighValueConfirmed(false);
    setAddress(user?.profile.address ?? '');
    void fetchPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token]);

  useEffect(() => {
    if (!preview) return;
    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(preview.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateRemaining();
    const id = setInterval(updateRemaining, 1000);
    return () => clearInterval(id);
  }, [preview]);

  async function fetchPreview(overrideAddress, overrideBudget = false) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch(
        '/api/orders/preview',
        {
          method: 'POST',
          body: JSON.stringify({
            ...(overrideAddress?.trim() ? { delivery_address: overrideAddress.trim() } : {}),
            ...(overrideBudget ? { override_budget: true } : {}),
          }),
        },
        token
      );
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview order');
    } finally {
      setLoading(false);
    }
  }

  async function handlePlaceOrder() {
    if (!token || !preview) return;
    setPlacing(true);
    setError(null);
    try {
      const order = await apiFetch(
        '/api/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            confirmation_id: preview.confirmationId,
            confirm_high_value: preview.requiresHighValueConfirmation ? highValueConfirmed : false,
          }),
        },
        token
      );
      await refreshCart();
      onClose();
      navigate(`/orders?placed=${encodeURIComponent(order.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order placement failed');
    } finally {
      setPlacing(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="order-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-full max-w-lg rounded-2xl border border-orange-100 bg-white p-0 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-orange-600" aria-hidden="true" />
          <h1 id="order-preview-title" className="text-lg font-extrabold text-zinc-900">
            Explicit Order Confirmation
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close confirmation dialog"
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[75vh] space-y-4 overflow-y-auto px-6 py-5">
        {loading && (
          <p className="py-8 text-center text-sm font-medium text-zinc-500">
            Validating constraints & generating cryptographic confirmation token...
          </p>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <p className="font-semibold">Guardrail Check</p>
            <p className="mt-1">{error}</p>
            {error.toLowerCase().includes('budget') && (
              <button
                type="button"
                onClick={() => fetchPreview(address, true)}
                className="mt-3 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Override Default Budget & Preview
              </button>
            )}
          </div>
        )}

        {preview && !loading && (
          <>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
              <div className="flex items-center justify-between font-semibold">
                <span>Cryptographic Confirmation Token</span>
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Expires in {secondsLeft}s
                </span>
              </div>
              <code className="mt-1.5 block break-all rounded bg-white/80 px-2 py-1 font-mono text-[11px] text-zinc-800">
                {preview.confirmationId}
              </code>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Restaurant & ETA
              </p>
              <p className="mt-0.5 text-base font-bold text-zinc-900">{preview.restaurant.name}</p>
              <p className="text-xs text-zinc-600">
                Delivering to <span className="font-semibold">{preview.deliveryAddress}</span>,{' '}
                {preview.deliveryCity} · Est. {preview.estimatedDeliveryMinutes} mins
              </p>
            </div>

            <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Order Items
              </p>
              <ul className="space-y-2 text-sm">
                {preview.items.map((item) => (
                  <li key={item.dishId} className="flex justify-between">
                    <span className="text-zinc-800">
                      {item.quantity} × {item.name}
                    </span>
                    <span className="font-semibold text-zinc-900">₹{item.lineTotal}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-between border-t border-zinc-200 pt-2.5 text-base font-extrabold text-zinc-900">
                <span>Final Total</span>
                <span>₹{preview.total}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="preview-address" className="block text-xs font-semibold text-zinc-700">
                Delivery Address (re-generates token if changed)
              </label>
              <div className="flex gap-2">
                <input
                  id="preview-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => fetchPreview(address)}
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                >
                  Update
                </button>
              </div>
            </div>

            {preview.requiresHighValueConfirmation && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-bold">High-Value Order Guardrail (&gt; ₹{preview.highValueThresholdInr})</p>
                    <p className="mt-0.5 text-xs">
                      Your order total is ₹{preview.total}. Please explicitly confirm this high-value purchase.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <input
                    id="confirm-high-value"
                    type="checkbox"
                    checked={highValueConfirmed}
                    onChange={(e) => setHighValueConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  <label htmlFor="confirm-high-value" className="text-xs font-bold text-amber-950">
                    I explicitly confirm placing this ₹{preview.total} order
                  </label>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-zinc-100 px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={
            !preview ||
            loading ||
            placing ||
            secondsLeft === 0 ||
            (preview.requiresHighValueConfirmation && !highValueConfirmed)
          }
          onClick={handlePlaceOrder}
          className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {placing ? 'Placing Order...' : `Confirm & Place Order · ₹${preview?.total ?? 0}`}
        </button>
      </div>
    </dialog>
  );
}

