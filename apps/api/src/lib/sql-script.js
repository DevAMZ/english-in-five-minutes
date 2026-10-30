// Separador para los scripts SQL versionados del proyecto, no para entradas HTTP.
export function sqlStatements(source) {
  let delimiter = ';',
    buffer = '';
  const statements = [];
  for (const line of source.split(/\r?\n/)) {
    const match = /^DELIMITER\s+(\S+)\s*$/i.exec(line);
    if (match) {
      delimiter = match[1];
      continue;
    }
    if (!buffer && (!line.trim() || line.trim().startsWith('--'))) continue;
    buffer += `${line}\n`;
    if (buffer.trimEnd().endsWith(delimiter)) {
      statements.push(buffer.trimEnd().slice(0, -delimiter.length));
      buffer = '';
    }
  }
  if (buffer.trim()) throw new Error('El script SQL contiene una sentencia sin terminar.');
  return statements;
}
