import mysql from 'mysql2/promise';

export function createDatabasePool(options) {
  const pool = mysql.createPool(options);
  pool.on('connection', (connection) => {
    // El driver encola esta inicialización antes de entregar la conexión al API.
    connection.query('CALL sp_connection_configure()', (error) => {
      if (error) connection.destroy();
    });
  });
  return pool;
}
