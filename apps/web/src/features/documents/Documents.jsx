import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Button,
  Field,
  Form,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  SelectField,
  ActionLink,
} from '../../components/ui';
import { scheduleDate } from '../booking/shared';
import { api, downloadPdf } from '../../services/api';
import { useResource } from '../../hooks/useResource';

export function PdfActions({ pdfPath, emailPath, filename, canEmail = true }) {
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(null),
    [message, setMessage] = useState(null);
  const request = useRef(null);
  async function download() {
    setBusy('download');
    setError(null);
    try {
      await downloadPdf(pdfPath, filename);
    } catch (error) {
      setError(error);
    } finally {
      setBusy('');
    }
  }
  async function email() {
    setBusy('email');
    setError(null);
    setMessage(null);
    request.current ||= crypto.randomUUID();
    try {
      const result = await api(emailPath, { method: 'POST', body: { requestId: request.current } });
      setMessage(result);
      if (result.delivery.status !== 'pending') request.current = null;
    } catch (error) {
      setError(error);
    } finally {
      setBusy('');
    }
  }
  return (
    <div className="document-actions no-print">
      <div className="document-buttons">
        <Button type="button" variant="secondary" disabled={!!busy} onClick={download}>
          Descargar PDF
        </Button>
        {canEmail && (
          <Button type="button" disabled={!!busy} onClick={email}>
            {busy === 'email'
              ? 'Enviando…'
              : message?.delivery.status === 'pending'
                ? 'Consultar envío'
                : 'Enviar a mi correo'}
          </Button>
        )}
      </div>
      {error && <Notice>{error.message}</Notice>}
      {message && (
        <Notice success={['accepted', 'saved'].includes(message.delivery.status)}>
          {message.message}
        </Notice>
      )}
    </div>
  );
}
export function CourseCertificate({ courseId }) {
  const resource = useResource(`/learning/courses/${courseId}/certificate`);
  const [certificate, setCertificate] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const c = certificate || resource.data?.certificate;
  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/learning/courses/${courseId}/certificate`, {
        method: 'POST',
        body: {},
      });
      setCertificate(result.certificate);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel assessment-section assessment-stack"
      aria-label="Constancia del curso"
    >
      <h2>Tu constancia de finalización.</h2>
      <ResourceState {...resource} retry={resource.reload} />
      {error && <Notice>{error.message}</Notice>}
      {c ? (
        <>
          <p>
            {c.is_valid
              ? '¡Un logro más! ✨ Tu constancia está disponible.'
              : 'Esta constancia no está vigente. Puedes consultar su historial.'}
          </p>
          <ActionLink className="button button-secondary" to={`/constancias/${c.folio}`}>
            Ver mi constancia
          </ActionLink>
        </>
      ) : (
        resource.data && (
          <>
            <p>
              Completa todas las lecciones publicadas y aprueba la evaluación con al menos 80 % para
              obtenerla.
            </p>
            <Button
              type="button"
              disabled={!resource.data.eligibility.can_issue}
              loading={busy}
              onClick={issue}
            >
              Emitir mi constancia
            </Button>
          </>
        )
      )}
    </section>
  );
}
export function CertificatePage() {
  const { folio } = useParams();
  const resource = useResource(`/certificates/${encodeURIComponent(folio)}`),
    c = resource.data?.certificate;
  return (
    <section className="container section-space document-page">
      <span className="eyebrow">UN LOGRO QUE TE ACOMPAÑA</span>
      <h1>Constancia de finalización.</h1>
      <ResourceState {...resource} retry={resource.reload} />
      {c && (
        <article className="panel assessment-stack">
          <Notice success={c.is_valid}>
            {c.is_valid
              ? 'Constancia vigente.'
              : 'Constancia no vigente. La verificación pública refleja su estado actual.'}
          </Notice>
          <h2>{c.course_title_snapshot}</h2>
          <p>{c.student_name_snapshot}</p>
          <dl className="document-facts">
            <div>
              <dt>Calificación</dt>
              <dd>{c.score_snapshot} %</dd>
            </div>
            <div>
              <dt>Fecha de emisión</dt>
              <dd>{scheduleDate(c.issued_at)}</dd>
            </div>
            <div>
              <dt>Folio</dt>
              <dd>{c.folio}</dd>
            </div>
          </dl>
          {c.revoked_reason && <p>Motivo: {c.revoked_reason}</p>}
          {c.is_valid && (
            <PdfActions
              key={folio}
              pdfPath={`/certificates/${folio}/pdf`}
              emailPath={`/certificates/${folio}/email`}
              filename={`constancia-${folio}.pdf`}
              canEmail={resource.data.can_email}
            />
          )}
          <Link className="text-link" to={`/verificar-constancia/${folio}`}>
            Consultar la verificación pública
          </Link>
          <Link className="text-link" to="/mis-cursos">
            Volver a Mis cursos
          </Link>
        </article>
      )}
    </section>
  );
}
export function VerifyCertificatePage() {
  const { folio } = useParams(),
    resource = useResource(`/public/certificates/${encodeURIComponent(folio)}`),
    c = resource.data?.certificate;
  return (
    <section className="container section-space document-page">
      <span className="eyebrow">ENGLISH IN FIVE MINUTES</span>
      <h1>Verificación de constancia.</h1>
      <ResourceState {...resource} retry={resource.reload} />
      {c && (
        <article className="panel assessment-stack">
          <Notice success={c.is_valid}>
            {c.is_valid ? 'Esta constancia está vigente.' : 'Esta constancia no está vigente.'}
          </Notice>
          <h2>{c.course_title}</h2>
          <p>Alumno: {c.student_initials}</p>
          <p>Emitida: {scheduleDate(c.issued_at)}</p>
          <p className="document-folio">Folio: {c.folio}</p>
          <p className="muted">
            Los datos personales completos y la calificación se consultan únicamente desde la cuenta
            autorizada.
          </p>
        </article>
      )}
    </section>
  );
}
export function AdminCertificates() {
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState({ search: '', status: '' }),
    [selected, setSelected] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState('');
  const resource = useResource(
    `/admin/certificates?page=${page}&limit=20&${new URLSearchParams(filters)}`,
  );
  async function revoke(event) {
    setBusy(true);
    setError(null);
    try {
      const reason = new FormData(event.currentTarget).get('reason').trim();
      const result = await api(`/admin/certificates/${selected.folio}/revoke`, {
        method: 'POST',
        body: { reason },
      });
      setMessage(result.message);
      setSelected(null);
      resource.reload();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">EL AVANCE SE CONVIERTE EN LOGROS</span>
          <h1>Constancias.</h1>
          <p>Consulta las constancias emitidas y administra su vigencia.</p>
        </div>
      </div>
      <Form
        className="admin-search"
        onSubmit={(e) => {
          setFilters(Object.fromEntries(new FormData(e.currentTarget)));
          setPage(1);
        }}
      >
        <Field name="search" label="Buscar constancias" type="search" maxLength={100} />
        <SelectField name="status" label="Vigencia">
          <option value="">Todas</option>
          <option value="active">Vigentes</option>
          <option value="revoked">No vigentes</option>
        </SelectField>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </Form>
      {message && <Notice success>{message}</Notice>}
      <ResourceState {...resource} retry={resource.reload} />
      {!resource.loading && resource.data?.total === 0 && (
        <p>Todavía no hay constancias para mostrar.</p>
      )}
      <div className="document-card-grid">
        {resource.data?.data.map((c) => (
          <article className="panel assessment-stack" key={c.id}>
            <h2>{c.course_title_snapshot}</h2>
            <p>{c.student_name_snapshot}</p>
            <p>
              {c.is_valid ? 'Vigente' : 'No vigente'} · {c.score_snapshot} %
            </p>
            <p>Emisión: {scheduleDate(c.issued_at)}</p>
            <ActionLink className="button button-secondary" to={`/constancias/${c.folio}`}>
              Ver constancia
            </ActionLink>
            <Button
              type="button"
              variant="secondary"
              disabled={c.status === 'revoked'}
              onClick={() => {
                setSelected(c);
                setError(null);
              }}
            >
              Revocar constancia
            </Button>
          </article>
        ))}
      </div>
      {resource.data?.total > 0 && (
        <Pagination page={page} limit={20} total={resource.data.total} onPage={setPage} />
      )}
      {selected && (
        <Modal
          title="Revocar constancia"
          onClose={() => {
            if (!busy) setSelected(null);
          }}
        >
          <Form onSubmit={revoke} className="assessment-stack">
            <p>
              Se conservarán los datos históricos y la verificación indicará que la constancia no
              está vigente.
            </p>
            <Field
              name="reason"
              label="Motivo de la revocación"
              required
              minLength={3}
              maxLength={500}
              multiline
              rows={3}
              disabled={busy}
            />
            {error && <Notice>{error.message}</Notice>}
            <Button type="submit" loading={busy}>
              Confirmar revocación
            </Button>
          </Form>
        </Modal>
      )}
    </>
  );
}
