import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CreditCard, ShieldCheck } from 'lucide-react';
import { Button, currency, Field, Notice, ResourceState } from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { HoldCountdown, scheduleDate } from '../booking/shared';
import { loadOpenpay, tokenize } from './openpay';

export default function CheckoutPage() {
  const { id } = useParams(),
    navigate = useNavigate();
  const reservation = useResource(`/reservations/${id}/checkout`),
    settings = useResource('/payments/config');
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [fieldErrors, setFieldErrors] = useState({});
  const provider = useRef(null),
    device = useRef(''),
    submitting = useRef(false),
    form = useRef(null);
  const data = reservation.data?.reservation;
  useEffect(() => {
    let active = true;
    if (settings.data?.enabled && data?.status === 'held' && !data.order_id) {
      loadOpenpay(settings.data)
        .then((sdk) => {
          if (!active) return;
          provider.current = sdk;
          if (!device.current) device.current = sdk.deviceData.setup();
          setReady(/^[a-zA-Z0-9]{32}$/.test(device.current));
        })
        .catch((error) => {
          if (active) setError(error);
        });
    }
    return () => {
      active = false;
    };
  }, [settings.data, data]);
  async function pay(event) {
    event.preventDefault();
    if (submitting.current || !ready || !data || data.order_id) return;
    setError(null);
    setFieldErrors({});
    const fields = new FormData(event.currentTarget);
    const card = {
      holder_name: fields.get('holder').trim(),
      card_number: fields.get('number').replace(/\s/g, ''),
      expiration_month: fields.get('month'),
      expiration_year: fields.get('year'),
      cvv2: fields.get('cvv'),
    };
    const invalidField = !provider.current.card.validateCardNumber(card.card_number)
      ? {
          name: 'number',
          message: 'El número de tarjeta no es válido. Revisa que no falten ni sobren dígitos.',
        }
      : !provider.current.card.validateExpiry(card.expiration_month, card.expiration_year)
        ? {
            name: 'year',
            message: 'Revisa el mes y el año: la fecha de vencimiento no es válida o ya pasó.',
          }
        : !provider.current.card.validateCVC(card.cvv2, card.card_number)
          ? { name: 'cvv', message: 'El código de seguridad no es válido para esta tarjeta.' }
          : null;
    if (invalidField) {
      setFieldErrors({ [invalidField.name]: invalidField.message });
      setError(new Error('Revisa el campo marcado antes de continuar.'));
      form.current.elements.namedItem(invalidField.name)?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    let sent = false;
    try {
      const tokenId = await tokenize(provider.current, card);
      form.current?.reset();
      sent = true;
      const result = await api('/payments', {
        method: 'POST',
        body: { reservationId: data.id, tokenId, deviceSessionId: device.current },
      });
      navigate(`/pagos/${result.payment.order_id}`, { replace: true });
    } catch (error) {
      setError(
        new Error(
          sent
            ? `${error.message} Revisaremos el estado del intento antes de permitir otro pago.`
            : error.message,
        ),
      );
      if (sent) reservation.reload();
    } finally {
      card.card_number = '';
      card.cvv2 = '';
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
          <p>Completa tu inscripción con una tarjeta de prueba.</p>
        </div>
      </div>
      <Notice success>Modo sandbox · Usamos tarjetas de prueba de Openpay.</Notice>
      <ResourceState {...reservation} retry={reservation.reload} />
      <ResourceState {...settings} retry={settings.reload} />
      {error && <Notice>{error.message}</Notice>}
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
                <p>Consulta su resultado para continuar.</p>
                <Link className="button button-primary" to={`/pagos/${data.order_id}`}>
                  Ver mi pago <ArrowUpRight size={18} />
                </Link>
              </>
            ) : data.status !== 'held' ? (
              <Notice>
                Este apartado ya no está vigente. Vuelve al catálogo y reserva un lugar antes de
                pagar.
              </Notice>
            ) : !settings.data?.enabled ? (
              <Notice>
                Los pagos de prueba aún no están configurados. Inténtalo cuando administración
                habilite Openpay sandbox.
              </Notice>
            ) : (
              <form
                ref={form}
                onSubmit={pay}
                autoComplete="off"
                onChange={() => {
                  setFieldErrors({});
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
                    hint="Visa de prueba: 4111 1111 1111 1111 (16 dígitos)."
                    error={fieldErrors.number}
                    required
                    inputMode="numeric"
                    pattern="[0-9 ]{13,23}"
                    maxLength={23}
                    autoComplete="cc-number"
                    placeholder="0000 0000 0000 0000"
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
                      error={fieldErrors.year}
                      required
                      inputMode="numeric"
                      pattern="[0-9]{2}"
                      maxLength={2}
                      placeholder="AA"
                      autoComplete="cc-exp-year"
                    />
                    <Field
                      name="cvv"
                      label="Código de seguridad"
                      error={fieldErrors.cvv}
                      required
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{3,4}"
                      maxLength={4}
                      autoComplete="off"
                      placeholder="CVV"
                    />
                  </div>
                  <Button type="submit" loading={busy} disabled={!ready}>
                    Pagar {currency(data.price_snapshot)} MXN <ArrowUpRight size={18} />
                  </Button>
                </fieldset>
                <p className="checkout-security">
                  <ShieldCheck size={19} /> Openpay recibe los datos de tu tarjeta. Tu banco puede
                  pedir una verificación adicional.
                </p>
                {!ready && <p role="status">Preparando la conexión segura con Openpay…</p>}
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
