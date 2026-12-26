import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { CartSidebar } from './components/CartSidebar';
import { OrderPreviewDialog } from './components/OrderPreviewDialog';
import { LandingAuthPage } from './pages/LandingAuthPage';
import { DiscoverPage } from './pages/DiscoverPage';
import { RestaurantDetailPage } from './pages/RestaurantDetailPage';
import { GenieChatPage } from './pages/GenieChatPage';
import { OrdersPage } from './pages/OrdersPage';
import { ProfilePage } from './pages/ProfilePage';

function AuthenticatedShell() {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#FFFBF7]">
      <Navbar onToggleMobileCart={() => setMobileCartOpen((v) => !v)} />

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 xl:grid-cols-12">
        <main id="main-content" className="min-w-0 xl:col-span-8">
          <Routes>
            <Route path="/" element={<DiscoverPage />} />
            <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />
            <Route path="/genie" element={<GenieChatPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <div className="hidden xl:col-span-4 xl:block">
          <div className="sticky top-24 h-[calc(100vh-7.5rem)]">
            <CartSidebar onOpenPreview={() => setPreviewOpen(true)} />
          </div>
        </div>
      </div>

      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40 xl:hidden">
          <div className="h-full w-full max-w-sm bg-[#FFFBF7] p-4 shadow-2xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-200"
              >
                Close Cart
              </button>
            </div>
            <div className="h-[calc(100%-2.5rem)]">
              <CartSidebar
                onOpenPreview={() => {
                  setMobileCartOpen(false);
                  setPreviewOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <OrderPreviewDialog open={previewOpen} onClose={() => setPreviewOpen(false)} />
    </div>
  );
}

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFFBF7]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-orange-200 border-t-orange-600" />
          <p className="mt-3 text-sm font-semibold text-zinc-600">Loading Twiggy Genie...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingAuthPage />;
  }

  return <AuthenticatedShell />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

