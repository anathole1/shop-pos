// The full list of things a role can be allowed to do.
const PERMISSIONS = [
  { key: 'sales.create', label: 'Sell products', description: 'Create sales and invoices from available stock' },
  { key: 'stock.view', label: 'View stock', description: 'See products and quantities in stock' },
  { key: 'stock.manage', label: 'Manage stock', description: 'Enter new stock, correct quantities, edit products, see cost prices' },
  { key: 'invoices.view', label: 'View all invoices', description: 'See and print every invoice, resend invoice emails' },
  { key: 'invoices.void', label: 'Cancel invoices', description: 'Cancel an invoice and return its items to stock' },
  { key: 'reports.view', label: 'View reports', description: 'See daily and period sales reports, including cost and profit' },
  { key: 'users.manage', label: 'Manage users', description: 'Create users, change their role, deactivate them' },
  { key: 'roles.manage', label: 'Manage roles', description: 'Create roles and choose their permissions' },
  { key: 'settings.manage', label: 'Manage settings', description: 'Change shop name, currency and notification emails' },
];

const ALL_KEYS = PERMISSIONS.map((p) => p.key);

// Roles created by setup. Admin always has everything and cannot be edited.
const DEFAULT_ROLES = [
  { name: 'Admin', description: 'Full access to everything', is_system: 1, permissions: ALL_KEYS },
  {
    name: 'Manager',
    description: 'Stock, sales, invoices and reports',
    is_system: 0,
    permissions: ['sales.create', 'stock.view', 'stock.manage', 'invoices.view', 'invoices.void', 'reports.view'],
  },
  {
    name: 'Cashier',
    description: 'Can sell and see invoices, cannot enter stock',
    is_system: 0,
    permissions: ['sales.create', 'stock.view', 'invoices.view'],
  },
];

module.exports = { PERMISSIONS, ALL_KEYS, DEFAULT_ROLES };
