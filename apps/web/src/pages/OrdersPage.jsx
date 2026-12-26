import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PackageCheck, Clock, CheckCircle2, XCircle, FastForward, Ban } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getStreamUrl } from '../lib/api';

const LIFECYCLE_STEPS = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
];

export function OrdersPage() {
  const { token, getCachedPageData, setCachedPageData } = useAuth();
  const [searchParams] = useSearchParams();
  const highlightedOrderId = searchParams.get('placed');

  const cachedOrders = getCachedPageData('orders');
  const [orders, setOrders] = useState(cachedOrders ?? []);
  const [loading, setLoading] = useState(!cachedOrders);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function loadOrders() {
    if (!token) return;
    try {
      const data = await apiFetch('/api/orders', {}, token);
      setOrders(data.orders);
      setCachedPageData('orders', data.orders);
    } catch (err) {
      if (!getCachedPageData('orders')) {
        setError(err instanceof Error ? err.message : 'Failed to load orders');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrders();
    if (!token) return;

    const es = new EventSource(getStreamUrl('/api/orders/stream', token));
    es.addEventListener('order_update', () => {
      void loadOrders();
    });
    const pollId = setInterval(() => {
      void loadOrders();
    }, 10000);
    return () => {
      clearInterval(pollId);
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleAdvance(orderId) {
    if (!token) return;
    setBusyId(orderId);
    setError(null);
    try {
      const updated = await apiFetch(
        `/api/orders/${orderId}/advance`,
        { method: 'POST', body: JSON.stringify({}) },
        token
      );
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? updated : o));
        setCachedPageData('orders', next);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(orderId) {
    if (!token) return;
    setBusyId(orderId);
    setError(null);
    try {
      const updated = await apiFetch(
        `/api/orders/${orderId}/cancel`,
        { method: 'POST', body: JSON.stringify({ reason: 'Cancelled from Orders dashboard' }) },
        token
      );
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? updated : o));
        setCachedPageData('orders', next);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <div className="h-56 animate-pulse rounded-2xl bg-white p-6" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-900">Orders & Live Tracking</h1>
          <p className="text-sm text-zinc-500">
            Real-time status updates stream automatically via Server-Sent Events (SSE).
          </p>
        </div>
      </div>

      {highlightedOrderId && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          Order <code className="font-mono">{highlightedOrderId}</code> confirmed and placed!
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-orange-100 bg-white p-12 text-center">
          <PackageCheck className="mx-auto h-10 w-10 text-orange-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-zinc-800">No orders placed yet</p>
          <p className="mt-1 text-sm text-zinc-500">
            Add dishes from Discover or ask Genie AI to place an order.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const isCancelled = order.status === 'CANCELLED';
            const isDelivered = order.status === 'DELIVERED';
            const currentStepIdx = LIFECYCLE_STEPS.findIndex((s) => s.key === order.status);
            const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED' || order.status === 'PREPARING';

            return (
              <article
                key={order.id}
                className={`rounded-3xl border bg-white p-6 shadow-xs ${
                  highlightedOrderId === order.id ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-orange-100'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-zinc-500">{order.id}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isCancelled
                            ? 'bg-rose-100 text-rose-800'
                            : isDelivered
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-orange-100 text-orange-800'
                        }`}
                      >
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h2 className="mt-1 text-lg font-extrabold text-zinc-900">
                      {order.restaurant.name}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {order.deliveryAddress}, {order.deliveryCity} ·{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-zinc-700">
                        <Clock className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                        ETA {order.estimatedDeliveryMinutes} mins
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-2 text-lg font-extrabold text-zinc-900">₹{order.total}</span>
                    {!isCancelled && !isDelivered && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleAdvance(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100 disabled:opacity-50"
                      >
                        <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                        Simulate Next Step
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleCancel(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>

                {!isCancelled ? (
                  <ol className="mt-5 grid grid-cols-5 gap-2" aria-label="Order progress">
                    {LIFECYCLE_STEPS.map((step, idx) => {
                      const reached = idx <= currentStepIdx;
                      return (
                        <li key={step.key} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-colors ${
                              reached ? 'bg-orange-600' : 'bg-zinc-200'
                            }`}
                          />
                          <p
                            className={`text-[11px] font-bold ${
                              reached ? 'text-orange-700' : 'text-zinc-400'
                            }`}
                          >
                            {step.label}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Order was cancelled
                  </div>
                )}

                <div className="mt-5 grid gap-4 border-t border-zinc-100 pt-4 md:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Items
                    </h3>
                    <ul className="mt-2 space-y-1 text-sm">
                      {order.items.map((item) => (
                        <li key={item.dishId} className="flex justify-between text-zinc-800">
                          <span>
                            {item.quantity} × {item.name}
                          </span>
                          <span className="font-semibold">₹{item.lineTotal}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Status History
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-zinc-600">
                      {order.statusHistory.map((h, idx) => (
                        <li key={idx} className="flex items-start justify-between gap-2">
                          <span>
                            <span className="font-bold text-zinc-800">{h.status}</span>
                            {h.note ? ` — ${h.note}` : ''}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                            {new Date(h.timestamp).toLocaleTimeString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

