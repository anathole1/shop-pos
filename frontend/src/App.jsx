import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Icon from './components/Icon.jsx';
import Logo from './components/Logo.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Sell from './pages/Sell.jsx';
import Stock from './pages/Stock.jsx';
import Invoices from './pages/Invoices.jsx';
import InvoiceDetail from './pages/InvoiceDetail.jsx';
import Reports from './pages/Reports.jsx';
import Users from './pages/Users.jsx';
import Roles from './pages/Roles.jsx';
import Settings from './pages/Settings.jsx';

// Each screen and the permissions that open it. The menu only shows what the user may use.
const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: 'grid', perms: ['reports.view'] },
  { to: '/sell', label: 'Sell', icon: 'cart', perms: ['sales.create'] },
  { to: '/stock', label: 'Stock', icon: 'box', perms: ['stock.view', 'stock.manage'] },
  { to: '/invoices', label: 'Invoices', icon: 'file', perms: ['invoices.view'] },
  { to: '/reports', label: 'Reports', icon: 'chart', perms: ['reports.view'] },
  { to: '/users', label: 'Users', icon: 'users', perms: ['users.manage'], group: 'Admin' },
  { to: '/roles', label: 'Roles', icon: 'shield', perms: ['roles.manage'], group: 'Admin' },
  { to: '/settings', label: 'Settings', icon: 'sliders', perms: null, group: 'Admin' },
];

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="topbar-date">
      {now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} • <strong>{now.toLocaleTimeString('en-GB')}</strong>
    </div>
  );
}

function Layout() {
  const { user, settings, can, logout } = useAuth();
  const items = NAV.filter((n) => !n.perms || can(...n.perms));
  // On a computer the menu sits beside the page. On phones and tablets it slides over the page and
  // closes again after a screen is chosen.
  const isSmall = () => window.matchMedia('(max-width: 900px)').matches;
  const [menuOpen, setMenuOpen] = useState(() => !isSmall());
  const location = useLocation();
  useEffect(() => { if (isSmall()) setMenuOpen(false); }, [location.pathname]);
  const link = (n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} />{n.label}</NavLink>;
  return (
    <div className={menuOpen ? 'shell' : 'shell menu-closed'}>
      <div className="sidebar-backdrop no-print" onClick={() => setMenuOpen(false)} />
      <aside className="sidebar no-print">
        <div className="brand">{settings.shop_logo ? <img className="brand-logo" src={`/uploads/shop/${settings.shop_logo}`} alt="" /> : <Logo size={46} />}<div className="brand-name">{settings.shop_name}</div><div className="brand-sub">POS &amp; Inventory</div></div>
        <nav>
          {items.filter((n) => !n.group).map(link)}
          <div className="nav-label">Admin</div>
          {items.filter((n) => n.group).map(link)}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar no-print">
          <div className="topbar-left">
            <button className="menu-btn" onClick={() => setMenuOpen(!menuOpen)} aria-label="Show or hide the menu"><Icon name="menu" size={20} /></button>
            <strong>{settings.shop_name}</strong>
          </div>
          <Clock />
          <div className="topbar-user">
            <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
            <div className="whoami-text"><strong>{user.name}</strong><span>{user.role}</span></div>
            <button className="signout" onClick={logout} title="Sign out"><Icon name="logout" size={16} /><span className="signout-text">Sign out</span></button>
          </div>
        </header>
        <main className="content"><div className="content-inner"><Outlet /></div></main>
      </div>
    </div>
  );
}

function Guard({ perms, children }) {
  const { can } = useAuth();
  if (!can(...perms)) {
    return <div className="card"><h2>No access</h2><p className="muted">Your role does not allow this screen. Ask an administrator if you need it.</p></div>;
  }
  return children;
}

function Home() {
  const { can } = useAuth();
  const first = NAV.find((n) => !n.perms || can(...n.perms));
  return <Navigate to={first.to} replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center muted">Loading…</div>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/dashboard" element={<Guard perms={['reports.view']}><Dashboard /></Guard>} />
        <Route path="/sell" element={<Guard perms={['sales.create']}><Sell /></Guard>} />
        <Route path="/stock" element={<Guard perms={['stock.view', 'stock.manage']}><Stock /></Guard>} />
        <Route path="/invoices" element={<Guard perms={['invoices.view']}><Invoices /></Guard>} />
        <Route path="/invoices/:id" element={<InvoiceDetail />} />
        <Route path="/reports" element={<Guard perms={['reports.view']}><Reports /></Guard>} />
        <Route path="/users" element={<Guard perms={['users.manage']}><Users /></Guard>} />
        <Route path="/roles" element={<Guard perms={['roles.manage']}><Roles /></Guard>} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
