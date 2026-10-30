import { useEffect, useRef, useState } from 'react';

export const academyZone = 'America/Mexico_City';
export const utcDate = (value) =>
  new Date(value.endsWith('Z') ? value : `${value.replace(' ', 'T')}Z`);
export const scheduleDate = (value) =>
  new Intl.DateTimeFormat('es-MX', {
    timeZone: academyZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(utcDate(value));
export function localInput(value) {
  if (!value) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: academyZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(utcDate(value))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export const reservationLabel = (status) =>
  ({
    held: 'Apartado vigente',
    expired: 'Vencida',
    cancelled: 'Cancelada',
    confirmed: 'Confirmada',
  })[status] || status;
export function ReservationStatus({ status }) {
  const style = {
    held: 'draft',
    confirmed: 'published',
    cancelled: 'inactive',
    expired: 'inactive',
  }[status];
  return <span className={`status status-${style}`}>{reservationLabel(status)}</span>;
}
export function HoldCountdown({ expiresAt, serverNow, onExpired }) {
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, utcDate(expiresAt) - utcDate(serverNow)),
  );
  const notified = useRef(false),
    callback = useRef(onExpired);
  callback.current = onExpired;
  useEffect(() => {
    const initial = Math.max(0, utcDate(expiresAt) - utcDate(serverNow));
    const anchor = performance.now();
    notified.current = false;
    const update = () => {
      const value = Math.max(0, initial - (performance.now() - anchor));
      setRemaining(value);
      if (value === 0 && !notified.current) {
        notified.current = true;
        callback.current?.();
      }
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, serverNow]);
  const seconds = Math.ceil(remaining / 1000);
  return (
    <span className="hold-countdown" aria-label="Tiempo restante del apartado">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} restantes
    </span>
  );
}
