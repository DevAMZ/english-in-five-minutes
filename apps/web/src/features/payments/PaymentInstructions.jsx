import { Printer } from 'lucide-react';
import { Button, Notice } from '../../components/ui';
import { scheduleDate } from '../booking/shared';

export const paymentMethodLabel = (method) =>
  ({
    card: 'Tarjeta',
    store: 'Efectivo Paynet',
    bank_account: 'Transferencia SPEI',
    alipay: 'Alipay',
  })[method] || 'Tarjeta';

export default function PaymentInstructions({ payment }) {
  if (!['store', 'bank_account'].includes(payment.payment_method) || payment.status !== 'pending')
    return null;
  return (
    <section className="payment-instructions">
      <h3>
        {payment.payment_method === 'store'
          ? 'Tu referencia Paynet'
          : 'Datos de tu transferencia SPEI'}
      </h3>
      <Notice>
        Tu pago está pendiente. La referencia no garantiza el cupo después de los 15 minutos del
        apartado. La inscripción se confirma al recibir y verificar el pago.
      </Notice>
      <dl className="payment-facts">
        {payment.payment_bank && (
          <div>
            <dt>Banco receptor</dt>
            <dd>{payment.payment_bank}</dd>
          </div>
        )}
        {payment.payment_clabe && (
          <div>
            <dt>CLABE</dt>
            <dd className="payment-reference">{payment.payment_clabe}</dd>
          </div>
        )}
        {payment.payment_reference && (
          <div>
            <dt>Referencia de pago</dt>
            <dd className="payment-reference">{payment.payment_reference}</dd>
          </div>
        )}
        {payment.reference_expires_at && (
          <div>
            <dt>Vigencia solicitada · Ciudad de México</dt>
            <dd>{scheduleDate(payment.reference_expires_at)}</dd>
          </div>
        )}
      </dl>
      {payment.barcode_url && (
        <img
          className="payment-barcode"
          src={payment.barcode_url}
          alt={`Código de barras de la referencia Paynet ${payment.payment_reference}`}
        />
      )}
      <p>
        {payment.payment_method === 'store'
          ? 'Presenta esta referencia en un establecimiento de la red Paynet y conserva tu recibo.'
          : 'Utiliza exactamente la CLABE y la referencia indicadas por Openpay, y conserva el comprobante de tu banco.'}
      </p>
      <p>
        Sandbox: utiliza la simulación de pagos de Openpay. Consulta el estado para comprobar el
        resultado y reutiliza esta referencia al volver a la página.
      </p>
      <Button variant="secondary" className="no-print" onClick={() => window.print()}>
        <Printer size={18} /> Imprimir datos de pago
      </Button>
    </section>
  );
}
