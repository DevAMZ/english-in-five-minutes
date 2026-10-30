import { createDatabasePool } from '../repositories/pool.js';
import { config } from '../config.js';
import { executeProcedure } from '../repositories/procedures.js';
import { databaseError } from '../lib/errors.js';

export default {
  name: 'db',
  actions: {
    procedure: {
      visibility: 'protected',
      async handler(ctx) {
        try {
          return await executeProcedure(this.pool, ctx.params.name, ctx.params.params);
        } catch (error) {
          if (error instanceof TypeError) throw error;
          this.logger.warn('Operación MySQL no completada.', { code: error.code });
          throw databaseError(error);
        }
      },
    },
  },
  created() {
    this.pool = createDatabasePool(config.db);
  },
  async stopped() {
    await this.pool.end();
  },
};
