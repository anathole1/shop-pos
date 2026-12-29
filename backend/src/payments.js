// Ways a customer can pay. The key is stored on the invoice; the label is what people see.
const PAYMENT_METHODS = [
  { key: 'CASH', label: 'Cash' },
  { key: 'MOMO', label: 'MTN MoMo' },
  { key: 'AIRTEL', label: 'Airtel Money' },
  { key: 'BANK', label: 'Bank Transfer' },
];
const paymentLabel = (key) => PAYMENT_METHODS.find((m) => m.key === key)?.label || key;

module.exports = { PAYMENT_METHODS, paymentLabel };
