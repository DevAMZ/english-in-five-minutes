const brands = [
  ['visa', 'Visa', 'visa.png'],
  ['mastercard', 'Mastercard', 'mastercard.svg'],
  ['american express', 'American Express', 'american-express.svg'],
  ['carnet', 'Carnet', 'carnet.svg'],
];
export default function PaymentBrands({ selected = '' }) {
  const active = selected.toLowerCase().replace(/[_-]/g, ' ');
  return (
    <div className="payment-brands" aria-label="Marcas de tarjetas admitidas">
      {brands.map(([key, label, file]) => (
        <span key={key} className={active === key ? 'selected' : ''} title={label}>
          <img src={`/payment-brands/${file}`} alt={label} width="58" height="36" />
        </span>
      ))}
    </div>
  );
}
