# Instrucciones del proyecto

- Usa ramas `feature/`, `fix/` o `docs/`, según el trabajo. El usuario pidió expresamente no usar el prefijo `codex/`.
- Conserva UTF-8, los emojis y la buena ortografía y los acentos en textos visibles. Usa identificadores sin acentos.
- Usa `INT` para identificadores SQL, no `BIGINT`.
- El acceso de la aplicación a MySQL debe pasar por procedimientos almacenados con parámetros. No añadas consultas SQL a los servicios.
- Consulta al usuario antes de introducir nuevas validaciones de negocio. Conserva las reglas ya aprobadas.
- Aplica filtros y paginación a las listas; evita cargar conjuntos completos de gran tamaño.
- No registres contraseñas, claves privadas ni archivos `.env` en Git o en las salidas de diagnóstico.
- No modifiques migraciones ya aplicadas; añade otra migración cuando corresponda.
- Desde el 6 de noviembre de 2026, el usuario pide controlar personalmente el consumo de Netlify. Trabaja y verifica en local por defecto. No publiques en Netlify, no subas ni mezcles cambios en la rama de publicación `main`, no actives builds ni ejecutes comprobaciones contra el sitio alojado sin una petición explícita del usuario para esa acción. Entrega los pasos de publicación para que el usuario los ejecute. Un `git push` a `main` puede disparar una publicación automática; hacerlo manualmente también consume créditos. Agrupa los cambios y conserva las preferencias de despliegue del usuario.
