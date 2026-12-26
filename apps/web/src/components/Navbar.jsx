import { NavLink } from 'react-router-dom';
import { Sparkles, Store, PackageCheck, UserCog, ShoppingBag, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar({ onToggleMobileCart }) {
  const { user, cart, logout } = useAuth();

  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
      isActive
        ? 'bg-orange-600 text-white shadow-sm'
        : 'text-zinc-700 hover:bg-orange-50 hover:text-orange-700'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-orange-100 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <NavLink to="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-lg font-extrabold tracking-tight text-zinc-900">
                Twiggy <span className="text-orange-600">Genie</span>
              </span>
              <span className="block text-[11px] font-medium text-zinc-500">
                MCP-Powered Ordering
              </span>
            </div>
          </NavLink>

          {user?.profile && (
            <div className="hidden items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50/70 px-3 py-1 text-xs font-medium text-zinc-800 lg:flex">
              <span>{user.profile.city}</span>
              <span className="text-orange-300">•</span>
              <span className="capitalize">{user.profile.diet}</span>
              {user.profile.allergens.length > 0 && (
                <>
                  <span className="text-orange-300">•</span>
                  <span className="inline-flex items-center gap-1 text-rose-700">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    No {user.profile.allergens.join(', ')}
                  </span>
                </>
              )}
              {user.profile.defaultBudget !== null && (
                <>
                  <span className="text-orange-300">•</span>
                  <span>Budget ₹{user.profile.defaultBudget}</span>
                </>
              )}
            </div>
          )}
        </div>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          <NavLink to="/" end className={navLinkClass}>
            <Store className="h-4 w-4" aria-hidden="true" />
            Discover
          </NavLink>
          <NavLink to="/genie" className={navLinkClass}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Genie AI
          </NavLink>
          <NavLink to="/orders" className={navLinkClass}>
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
            Orders
          </NavLink>
          <NavLink to="/profile" className={navLinkClass}>
            <UserCog className="h-4 w-4" aria-hidden="true" />
            Profile & MCP
          </NavLink>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMobileCart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100 xl:hidden"
            aria-label="Open shopping cart"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{cart?.itemCount ?? 0}</span>
            {cart && cart.total > 0 && <span>· ₹{cart.total}</span>}
          </button>

          {user && (
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          )}
        </div>
      </div>

      <nav aria-label="Mobile" className="flex items-center justify-around border-t border-orange-100 px-2 py-1.5 md:hidden">
        <NavLink to="/" end className={navLinkClass}>
          <Store className="h-4 w-4" aria-hidden="true" />
          Discover
        </NavLink>
        <NavLink to="/genie" className={navLinkClass}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Genie
        </NavLink>
        <NavLink to="/orders" className={navLinkClass}>
          <PackageCheck className="h-4 w-4" aria-hidden="true" />
          Orders
        </NavLink>
        <NavLink to="/profile" className={navLinkClass}>
          <UserCog className="h-4 w-4" aria-hidden="true" />
          MCP
        </NavLink>
      </nav>
    </header>
  );
}

