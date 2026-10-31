import mysql from 'mysql2/promise';

// En local se mantiene localhost. En Aiven se usa el host de cuenta de ese entorno.
export function testAccount(username) {
  return `${mysql.escape(username)}@${mysql.escape(process.env.DB_ACCOUNT_HOST || 'localhost')}`;
}
