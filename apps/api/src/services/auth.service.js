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
  googleChallengeSchema,
  googleCredentialSchema,
  googleProfileSchema,
} from '../validators/index.js';
import {
  hash,
  newToken,
  sessionToken,
  setSessionCookie,
  requireRole,
  googleBrowserToken,
  setGoogleBrowserCookie,
  googleLoginNonce,
} from '../lib/security.js';
import { fail } from '../lib/errors.js';
import { config } from '../config.js';
import { createGoogleVerifier, googleClientIdPattern } from '../lib/google.js';

const genericRecovery =
  'Si el correo está registrado, recibirás un enlace para recuperar tu contraseña.';
export default {
  name: 'auth',
  dependencies: ['db', 'mailer'],
  actions: {
    googleConfiguration: {
      handler() {
        const enabled = googleClientIdPattern.test(config.googleClientId);
        // Google necesita este identificador público. No devolver secretos ni process.env.
        return { enabled, clientId: enabled ? config.googleClientId : null };
      },
    },
    googleStatus: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const status = first(await call(ctx, 'sp_google_status', [user.id]));
        return { linked: Boolean(status.linked), hasPassword: Boolean(status.has_password) };
      },
    },
    googleChallenge: {
      async handler(ctx) {
        this.requireGoogle();
        await this.googleRequestLimit(ctx);
        const data = validate(googleChallengeSchema, ctx.params);
        if (data.purpose === 'login') {
          if (ctx.meta.user)
            throw fail(
              'Para asociar Google a tu cuenta, utiliza la sección de Mi cuenta.',
              409,
              'GOOGLE_LINK_REQUIRED',
            );
          let existingBrowser;
          try {
            existingBrowser = googleBrowserToken(ctx);
          } catch (error) {
            if (error.type !== 'GOOGLE_CHALLENGE_INVALID') throw error;
          }
          if (existingBrowser) {
            const nonce = googleLoginNonce(existingBrowser);
            const challenge = first(
              await call(ctx, 'sp_google_challenge_get', [hash(nonce), hash(existingBrowser)]),
            );
            if (challenge?.purpose === 'login')
              return { nonce, expiresIn: challenge.expires_in, clientId: config.googleClientId };
          }
        }
        let userId = null,
          verifiedHash = null,
          session = null;
        if (data.purpose === 'link') {
          const user = requireRole(ctx);
          const account = hash(`account:${user.email}`),
            ip = hash(`ip:${ctx.meta.ip}`);
          const limits = first(await call(ctx, 'sp_auth_limits', [account, ip]));
          if (Number(limits.failures) >= 5)
            throw fail(
              'Demasiados intentos. Inténtalo nuevamente en 15 minutos.',
              429,
              'RATE_LIMITED',
            );
          const current = first(await call(ctx, 'sp_auth_find', [user.email]));
          const valid = await bcrypt.compare(
            data.password || '',
            current?.password_hash || this.dummyHash,
          );
          if (
            !valid ||
            !current?.active ||
            current.id !== user.id ||
            !current.password_hash ||
            Buffer.byteLength(data.password || '', 'utf8') > 72
          ) {
            await call(ctx, 'sp_auth_failure', [account, ip]);
            throw fail(
              'La contraseña actual no es correcta. Revísala para vincular Google.',
              400,
              'INVALID_CREDENTIALS',
            );
          }
          userId = user.id;
          verifiedHash = current.password_hash;
          session = hash(sessionToken(ctx));
        }
        const browser = newToken(),
          nonce = data.purpose === 'login' ? googleLoginNonce(browser) : newToken();
        await call(ctx, 'sp_google_challenge_start', [
          hash(nonce),
          hash(browser),
          data.purpose,
          userId,
          session,
          verifiedHash,
        ]);
        setGoogleBrowserCookie(ctx, browser);
        return { nonce, expiresIn: 300, clientId: config.googleClientId };
      },
    },
    googleLogin: {
      async handler(ctx) {
        this.requireGoogle();
        await this.googleRequestLimit(ctx);
        if (ctx.meta.user)
          throw fail('Vincula Google desde Mi cuenta.', 409, 'GOOGLE_LINK_REQUIRED');
        const data = validate(googleCredentialSchema, ctx.params);
        const { identity, browser } = await this.googleIdentity(ctx, data.credential, 'login');
        const state = first(
          await call(ctx, 'sp_google_account_state', [identity.sub, identity.email]),
        );
        if (!state.linked && state.email_exists)
          throw fail(
            'Inicia sesión con tu contraseña y vincula Google desde Mi cuenta.',
            409,
            'GOOGLE_LINK_REQUIRED',
          );
        let profile = { firstName: null, lastName: null };
        if (!state.linked) {
          const parsed = googleProfileSchema.safeParse({
            firstName: data.firstName ?? identity.given_name ?? '',
            lastName: data.lastName ?? identity.family_name ?? '',
          });
          if (!parsed.success) {
            const fields = {};
            for (const issue of parsed.error.issues) fields[issue.path[0]] ??= issue.message;
            throw fail(
              'Completa tu nombre y apellidos para crear la cuenta.',
              422,
              'GOOGLE_PROFILE_REQUIRED',
              fields,
            );
          }
          profile = parsed.data;
        }
        const token = newToken();
        const user = first(
          await call(ctx, 'sp_google_signin', [
            hash(identity.nonce),
            hash(browser),
            identity.sub,
            identity.email,
            profile.firstName,
            profile.lastName,
            hash(token),
          ]),
        );
        setSessionCookie(ctx, token);
        setGoogleBrowserCookie(ctx, '', true);
        return { user };
      },
    },
    googleLink: {
      async handler(ctx) {
        this.requireGoogle();
        await this.googleRequestLimit(ctx);
        const user = requireRole(ctx);
        const data = validate(googleCredentialSchema, ctx.params);
        const { identity, browser } = await this.googleIdentity(ctx, data.credential, 'link');
        await call(ctx, 'sp_google_link', [
          hash(identity.nonce),
          hash(browser),
          user.id,
          hash(sessionToken(ctx)),
          identity.sub,
          identity.email,
        ]);
        setGoogleBrowserCookie(ctx, '', true);
        return {
          linked: true,
          message: 'Google quedó vinculado. Ya puedes usarlo para iniciar sesión.',
        };
      },
    },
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
        setGoogleBrowserCookie(ctx, '', true);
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
    async googleRequestLimit(ctx) {
      const result = first(
        await call(ctx, 'sp_google_request_limit', [hash(`google-post:${ctx.meta.ip}`)]),
      );
      if (!result.allowed) {
        const seconds = Math.max(1, Math.min(60, Number(result.retry_after) || 60));
        const error = fail(
          `Demasiadas solicitudes de Google. Vuelve a intentarlo en ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}.`,
          429,
          'GOOGLE_RATE_LIMITED',
        );
        error.data = { retryAfter: seconds };
        throw error;
      }
    },
    requireGoogle() {
      if (!googleClientIdPattern.test(config.googleClientId))
        throw fail(
          'El acceso con Google todavía no está configurado.',
          503,
          'GOOGLE_NOT_CONFIGURED',
        );
    },
    async googleIdentity(ctx, credential, purpose) {
      const browser = googleBrowserToken(ctx);
      const identity = await this.verifyGoogle(credential);
      const challenge = first(
        await call(ctx, 'sp_google_challenge_get', [hash(identity.nonce), hash(browser)]),
      );
      if (
        !challenge ||
        challenge.purpose !== purpose ||
        (purpose === 'link' &&
          (challenge.user_id !== ctx.meta.user?.id ||
            challenge.session_hash !== hash(sessionToken(ctx))))
      )
        throw fail(
          'El intento de acceso con Google venció o ya fue utilizado. Inicia otro.',
          400,
          'GOOGLE_CHALLENGE_INVALID',
        );
      return { identity, browser };
    },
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
  created() {
    this.verifyGoogle = createGoogleVerifier(config.googleClientId);
  },
};
