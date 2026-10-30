import bcrypt from 'bcrypt';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { call, first } from '../repositories/procedures.js';
import {
  validate,
  signupSchema,
  loginSchema,
  forgotSchema,
  resetSchema,
} from '../validators/index.js';
import { hash, newToken, sessionToken, setSessionCookie } from '../lib/security.js';
import { fail } from '../lib/errors.js';

const genericRecovery =
  'Si el correo está registrado, recibirás un enlace para recuperar tu contraseña.';
export default {
  name: 'auth',
  dependencies: ['db', 'mailer'],
  actions: {
    signup: {
      async handler(ctx) {
        const data = validate(signupSchema, ctx.params);
        await this.requestLimit(ctx, 'signup', 5, 900);
        await call(ctx, 'sp_auth_signup', [
          data.firstName,
          data.lastName,
          data.email,
          data.phone || null,
          await bcrypt.hash(data.password, 12),
        ]);
        ctx.meta.$statusCode = 201;
        return { message: 'Tu cuenta está lista. Ya puedes iniciar sesión.' };
      },
    },
    login: {
      async handler(ctx) {
        const data = validate(loginSchema, ctx.params);
        const account = hash(`account:${data.email}`),
          ip = hash(`ip:${ctx.meta.ip}`);
        const limits = first(await call(ctx, 'sp_auth_limits', [account, ip]));
        if (Number(limits.failures) >= 5)
          throw fail(
            'Demasiados intentos. Inténtalo nuevamente en 15 minutos.',
            429,
            'RATE_LIMITED',
          );
        const user = first(await call(ctx, 'sp_auth_find', [data.email]));
        const valid = await bcrypt.compare(data.password, user?.password_hash || this.dummyHash);
        if (!user || !user.active || !valid || Buffer.byteLength(data.password, 'utf8') > 72) {
          await call(ctx, 'sp_auth_failure', [account, ip]);
          throw fail('El correo o la contraseña son incorrectos.', 401, 'INVALID_CREDENTIALS');
        }
        const token = newToken();
        const profile = first(
          await call(ctx, 'sp_auth_session_create', [user.id, hash(token), user.password_hash]),
        );
        setSessionCookie(ctx, token);
        return { user: profile };
      },
    },
    me: {
      async handler(ctx) {
        return { user: ctx.meta.user || null };
      },
    },
    logout: {
      async handler(ctx) {
        const token = sessionToken(ctx);
        if (token) await call(ctx, 'sp_auth_session_delete', [hash(token)]);
        setSessionCookie(ctx, '', true);
        return { message: 'Cerraste sesión correctamente.' };
      },
    },
    forgot: {
      async handler(ctx) {
        const started = performance.now();
        const { email } = validate(forgotSchema, ctx.params);
        await this.requestLimit(ctx, 'forgot', 5, 900);
        const limit = first(
          await call(ctx, 'sp_request_limit', [hash(`forgot-account:${email}`), 5, 900]),
        );
        if (limit.allowed) {
          const token = newToken();
          const user = first(await call(ctx, 'sp_auth_reset_start', [email, hash(token)]));
          if (user) {
            try {
              await ctx.call('mailer.passwordReset', {
                email: user.email,
                firstName: user.first_name,
                token,
              });
            } catch {
              this.logger.error(
                'No se pudo entregar el correo de recuperación. Revisa la configuración del transporte.',
              );
            }
          }
        }
        await delay(Math.max(0, 400 - (performance.now() - started)));
        return { message: genericRecovery };
      },
    },
    reset: {
      async handler(ctx) {
        const data = validate(resetSchema, ctx.params);
        await this.requestLimit(ctx, 'reset', 5, 900);
        await call(ctx, 'sp_auth_reset_finish', [
          hash(data.token),
          await bcrypt.hash(data.password, 12),
        ]);
        setSessionCookie(ctx, '', true);
        return { message: 'Tu contraseña se actualizó. Inicia sesión con la nueva contraseña.' };
      },
    },
  },
  methods: {
    async requestLimit(ctx, action, limit, seconds) {
      const result = first(
        await call(ctx, 'sp_request_limit', [hash(`${action}:${ctx.meta.ip}`), limit, seconds]),
      );
      if (!result.allowed)
        throw fail(
          'Demasiadas solicitudes. Inténtalo nuevamente en 15 minutos.',
          429,
          'RATE_LIMITED',
        );
    },
  },
  async started() {
    this.dummyHash = await bcrypt.hash(newToken(), 12);
  },
};
