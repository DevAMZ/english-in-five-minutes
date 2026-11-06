import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  CreditCard,
  ShieldCheck,
  Banknote,
  Landmark,
  Wallet,
} from 'lucide-react';
import {
  Button,
  currency,
  Field,
  Notice,
  ResourceState,
  ActionLink,
  SelectField,
  Form,
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { HoldCountdown, scheduleDate } from '../booking/shared';
import { loadOpenpay, tokenize } from './openpay';
import PaymentBrands from './PaymentBrands';
const methods = {
  card: {
    label: 'Tarjeta',
    Icon: CreditCard,
  },
  store: {
    label: 'Efectivo Paynet',
    Icon: Banknote,
  },
  bank_account: {
    label: 'Transferencia SPEI',
    Icon: Landmark,
  },
  alipay: {
    label: 'Alipay',
    Icon: Wallet,
  },
};
export default function CheckoutPage() {
  const { id } = useParams(),
    navigate = useNavigate();
  const reservation = useResource(`/reservations/${id}/checkout`),
    settings = useResource('/payments/config');
  const [method, setMethod] = useState('card'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const submitting = useRef(false);
  const data = reservation.data?.reservation;
  async function pay(fields) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api('/payments', {
        method: 'POST',
        body: {
          reservationId: data.id,
          method,
          ...fields,
        },
      });
      navigate(`/pagos/${result.payment.order_id}`, {
        replace: true,
      });
    } catch (error) {
      setError(error);
      reservation.reload();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="container section-space checkout-page">
      <Link className="text-link" to="/mi-cuenta#mis-reservas">
        <ArrowLeft size={18} /> Mis reservas
      </Link>
      <div className="section-heading">
        <div>
          <span className="eyebrow">TU SIGUIENTE PASO EMPIEZA AQUÍ</span>
          <h1>
            Un paso más.
            <br />
            <em>Tu lugar te espera.</em>
          </h1>
          <p>Elige cómo completar tu inscripción.</p>
        </div>
      </div>
      <Notice success>Modo sandbox · Operaciones de prueba con Openpay.</Notice>
      <ResourceState {...reservation} retry={reservation.reload} />
      <ResourceState {...settings} retry={settings.reload} />
      {error && (
        <Notice>{error.message} Consulta el estado del intento antes de volver a pagar.</Notice>
      )}
      {data && (
        <div className="checkout-grid">
          <aside className="checkout-summary">
            <span className="eyebrow">TU INSCRIPCIÓN</span>
            <h2>{data.course_title_snapshot}</h2>
            <p>{scheduleDate(data.starts_at)}</p>
            <p>Hora de Ciudad de México.</p>
            <div className="checkout-total">
              <span>Total en MXN</span>
              <strong>{currency(data.price_snapshot)}</strong>
            </div>
            <small>Reserva #{data.id}</small>
            {data.status === 'held' && (
              <HoldCountdown
                expiresAt={data.expires_at}
                serverNow={data.server_now}
                onExpired={reservation.reload}
              />
            )}
          </aside>
          <div className="panel checkout-form">
            {data.order_id ? (
              <>
                <h2>Ya existe un intento de pago.</h2>
                <p>Consulta su resultado o su referencia para continuar.</p>
                <ActionLink className="button button-primary" to={`/pagos/${data.order_id}`}>
                  Ver mi pago <ArrowUpRight size={18} />
                </ActionLink>
              </>
            ) : data.status !== 'held' ? (
              <Notice>
                Este apartado ya no está vigente. Vuelve al catálogo y reserva un lugar antes de
                pagar.
              </Notice>
            ) : !settings.data?.enabled ? (
              <Notice>Los pagos de prueba aún no están configurados.</Notice>
            ) : (
              <>
                <div className="payment-methods" role="group" aria-label="Método de pago">
                  {(settings.data.methods || ['card']).map((value) => {
                    const item = methods[value];
                    return (
                      <Button
                        key={value}
                        type="button"
                        aria-pressed={method === value}
                        disabled={busy}
                        onClick={() => {
                          setMethod(value);
                          setError(null);
                        }}
                      >
                        <item.Icon size={21} />
                        {item.label}
                      </Button>
                    );
                  })}
                </div>
                {method === 'card' ? (
                  <CardCheckout
                    key={data.id}
                    settings={settings.data}
                    reservation={data}
                    busy={busy}
                    onBusy={setBusy}
                    onPay={pay}
                  />
                ) : (
                  <section className="alternative-payment">
                    <h2>{methods[method].label}</h2>
                    <p>
                      {method === 'store'
                        ? 'Genera una referencia y un código de barras para pagar en establecimientos de la red Paynet.'
                        : method === 'bank_account'
                          ? 'Obtén la CLABE y los datos para completar tu pago mediante SPEI.'
                          : 'Continúa en el sitio de Openpay para completar el pago con tu cuenta de Alipay.'}
                    </p>
                    <Notice>
                      Generar la referencia no confirma tu inscripción. El apartado dura 15 minutos;
                      después, la confirmación depende del cupo disponible al recibir el pago.
                    </Notice>
                    <p>
                      {method === 'alipay'
                        ? 'El enlace tendrá la vigencia indicada por Openpay.'
                        : 'La referencia tendrá hasta 24 horas de vigencia, sin superar el inicio del horario.'}
                    </p>
                    <Button type="button" loading={busy} onClick={() => pay({})}>
                      {method === 'alipay' ? 'Continuar con Alipay' : 'Generar datos de pago'}{' '}
                      <ArrowUpRight size={18} />
                    </Button>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
function CardCheckout({ settings, reservation, busy, onBusy, onPay }) {
  const provider = useRef(null),
    device = useRef(''),
    form = useRef(null),
    preparing = useRef(false);
  const [ready, setReady] = useState(false),
    [error, setError] = useState(null),
    [fields, setFields] = useState({});
  const [card, setCard] = useState(null),
    [token, setToken] = useState(''),
    [brand, setBrand] = useState('');
  const [installments, setInstallments] = useState(1),
    [points, setPoints] = useState('NONE');
  const cvvLength = brand.toLowerCase().replace(/[_-]/g, ' ') === 'american express' ? 4 : 3;
  useEffect(() => {
    let active = true;
    loadOpenpay(settings)
      .then((sdk) => {
        if (!active) return;
        provider.current = sdk;
        device.current = sdk.deviceData.setup();
        setReady(/^[a-zA-Z0-9]{32}$/.test(device.current));
      })
      .catch((error) => {
        if (active) setError(error);
      });
    return () => {
      active = false;
    };
  }, [settings]);
  function formatNumber(input, value = input.value, cursor = input.selectionStart ?? value.length) {
    const raw = value.replace(/\D/g, '');
    const number = raw.slice(0, /^3[47]/.test(raw) ? 15 : 16);
    const before = value.slice(0, cursor).replace(/\D/g, '').length;
    input.value = number.replace(/(\d{4})(?=\d)/g, '$1 ');
    const position = Math.min(input.value.length, before + Math.floor(Math.max(0, before - 1) / 4));
    input.setSelectionRange(position, position);
    const cvv = form.current?.elements.namedItem('cvv');
    if (cvv && cvv.maxLength !== (/^3[47]/.test(number) ? 4 : 3)) cvv.value = '';
    setBrand(provider.current?.card.cardType(number) || '');
    setFields({});
    setError(null);
  }
  function formatCvv(input, value = input.value, cursor = input.selectionStart ?? value.length) {
    const position = Math.min(value.slice(0, cursor).replace(/\D/g, '').length, cvvLength);
    input.value = value.replace(/\D/g, '').slice(0, cvvLength);
    input.setSelectionRange(position, position);
    setFields({});
    setError(null);
  }
  async function prepare(event) {
    event.preventDefault();
    if (preparing.current || !ready) return;
    const values = new FormData(event.currentTarget);
    const input = {
      holder_name: values.get('holder').trim(),
      card_number: values.get('number').replace(/\s/g, ''),
      expiration_month: values.get('month'),
      expiration_year: values.get('year'),
      cvv2: values.get('cvv'),
    };
    const expectedCvvLength = /^3[47]/.test(input.card_number) ? 4 : 3;
    const invalid = !provider.current.card.validateCardNumber(input.card_number)
      ? {
          number: 'El número de tarjeta no es válido.',
        }
      : !provider.current.card.validateExpiry(input.expiration_month, input.expiration_year)
        ? {
            year: 'Revisa el mes y el año de vencimiento.',
          }
        : !new RegExp(`^[0-9]{${expectedCvvLength}}$`).test(input.cvv2) ||
            !provider.current.card.validateCVC(input.cvv2, input.card_number)
          ? {
              cvv: `El código de seguridad debe tener ${expectedCvvLength} dígitos.`,
            }
          : null;
    if (invalid) {
      setFields(invalid);
      return;
    }
    preparing.current = true;
    onBusy(true);
    setError(null);
    setFields({});
    try {
      const tokenId = await tokenize(provider.current, input);
      const result = await api('/payments/card-options', {
        method: 'POST',
        body: {
          reservationId: reservation.id,
          tokenId,
        },
      });
      form.current?.reset();
      setToken(tokenId);
      setCard(result.card);
      setInstallments(1);
      setPoints('NONE');
    } catch (error) {
      setError(error);
    } finally {
      input.card_number = '';
      input.cvv2 = '';
      preparing.current = false;
      onBusy(false);
    }
  }
  return (
    <>
      <PaymentBrands selected={card?.brand || brand} />
      {error && <Notice>{error.message}</Notice>}
      {card ? (
        <Form
          className="stack-form"
          onSubmit={(event) => {
            event.preventDefault();
            onPay({
              tokenId: token,
              deviceSessionId: device.current,
              installments,
              points,
            });
          }}
        >
          <h2>Revisa tu forma de pago</h2>
          <p>
            {card.brand} ···· {card.last4}
            {card.type === 'credit' ? ' · Crédito' : card.type === 'debit' ? ' · Débito' : ''}
          </p>
          {card.installments.length > 0 ? (
            <SelectField
              value={installments}
              disabled={busy || points !== 'NONE'}
              onChange={(event) => setInstallments(Number(event.target.value))}
              label="Plazo de pago"
              hint="Los plazos están sujetos a las condiciones y aprobación del banco emisor."
            >
              <option value={1}>Una sola exhibición</option>
              {card.installments.map((term) => (
                <option key={term} value={term}>
                  {term} meses sin intereses
                </option>
              ))}
            </SelectField>
          ) : (
            <p>Pago en una sola exhibición.</p>
          )}
          {card.points && (
            <SelectField
              value={points}
              disabled={busy}
              onChange={(event) => {
                setPoints(event.target.value);
                setInstallments(1);
              }}
              label="Pago con puntos"
              hint={
                card.points_balance != null
                  ? `Puntos disponibles equivalentes a ${currency(card.points_balance)} MXN.`
                  : undefined
              }
            >
              <option value="NONE">Sin utilizar puntos</option>
              <option value="MIXED">Puntos y pesos</option>
              {card.points_full_payment && <option value="ONLY_POINTS">Solo puntos</option>}
            </SelectField>
          )}
          <Button type="submit" loading={busy}>
            Pagar {currency(reservation.price_snapshot)} MXN <ArrowUpRight size={18} />
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setCard(null);
              setToken('');
              setBrand('');
            }}
          >
            Cambiar tarjeta
          </Button>
        </Form>
      ) : (
        <Form
          ref={form}
          onSubmit={prepare}
          autoComplete="off"
          onChange={() => {
            setFields({});
            setError(null);
          }}
        >
          <h2>
            <CreditCard size={23} /> Datos de tu tarjeta
          </h2>
          <fieldset disabled={busy || !ready}>
            <Field
              name="holder"
              label="Nombre del titular"
              required
              minLength={2}
              maxLength={100}
              autoComplete="cc-name"
              placeholder="Como aparece en la tarjeta"
            />
            <Field
              name="number"
              label="Número de tarjeta de prueba"
              required
              inputMode="numeric"
              pattern="[0-9]{4}( [0-9]{4}){2} [0-9]{3,4}"
              maxLength={19}
              onChange={(event) => formatNumber(event.currentTarget)}
              onPaste={(event) => {
                event.preventDefault();
                const input = event.currentTarget;
                const start = input.selectionStart ?? input.value.length;
                const end = input.selectionEnd ?? start;
                const pasted = event.clipboardData.getData('text').replace(/\D/g, '');
                formatNumber(
                  input,
                  input.value.slice(0, start) + pasted + input.value.slice(end),
                  start + pasted.length,
                );
              }}
              onKeyDown={(event) => {
                const input = event.currentTarget;
                const start = input.selectionStart;
                if (start == null || start !== input.selectionEnd || event.ctrlKey || event.metaKey)
                  return;
                if (event.key === 'Backspace' && input.value[start - 1] === ' ')
                  input.setSelectionRange(start - 1, start - 1);
                else if (event.key === 'Delete' && input.value[start] === ' ')
                  input.setSelectionRange(start + 1, start + 1);
              }}
              autoComplete="cc-number"
              placeholder="0000 0000 0000 0000"
              hint="Pruebas: débito 4111 1111 1111 1111; crédito 4242 4242 4242 4242."
              error={fields.number}
            />
            <div className="checkout-card-fields">
              <Field
                name="month"
                label="Mes"
                required
                inputMode="numeric"
                pattern="0[1-9]|1[0-2]"
                maxLength={2}
                placeholder="MM"
                autoComplete="cc-exp-month"
              />
              <Field
                name="year"
                label="Año"
                required
                inputMode="numeric"
                pattern="[0-9]{2}"
                maxLength={2}
                placeholder="AA"
                autoComplete="cc-exp-year"
                error={fields.year}
              />
              <Field
                name="cvv"
                label="Código de seguridad"
                required
                type="password"
                inputMode="numeric"
                pattern={`[0-9]{${cvvLength}}`}
                minLength={cvvLength}
                maxLength={cvvLength}
                onChange={(event) => formatCvv(event.currentTarget)}
                onPaste={(event) => {
                  event.preventDefault();
                  const input = event.currentTarget;
                  const start = input.selectionStart ?? input.value.length;
                  const end = input.selectionEnd ?? start;
                  const pasted = event.clipboardData.getData('text').replace(/\D/g, '');
                  formatCvv(
                    input,
                    input.value.slice(0, start) + pasted + input.value.slice(end),
                    start + pasted.length,
                  );
                }}
                autoComplete="off"
                placeholder="CVV"
                hint={`${cvvLength} dígitos.`}
                error={fields.cvv}
              />
            </div>
            <Button type="submit" loading={busy} disabled={!ready}>
              Continuar <ArrowUpRight size={18} />
            </Button>
          </fieldset>
          {!ready && <p role="status">Preparando la conexión segura con Openpay…</p>}
        </Form>
      )}
      <p className="checkout-security">
        <ShieldCheck size={19} /> Openpay recibe los datos de tu tarjeta. Tu banco puede pedir una
        verificación adicional.
      </p>
    </>
  );
}
