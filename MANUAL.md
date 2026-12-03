# Manual de uso — Control de acceso al comedor

Este manual es para encargados del comedor, administradores y personal de consulta (RH, jefaturas). La instalación está en [DEPLOY.md](DEPLOY.md).

Formatos que usa el sistema: fechas **DD/MM/AAAA** y horas **hh:mm AM/PM**, en la zona horaria de la planta.

---

## 1. La tablet del comedor

### Registro de un empleado

1. El empleado teclea su **número de empleado**. Los ceros a la izquierda no importan: `00450` y `450` son el mismo.
2. Toca **Confirmar**.
3. Con el registro aceptado, la pantalla se pone en verde («¡Buen provecho!») y se imprime el ticket con folio, nombre, turno, fecha y hora.

Mensajes posibles:

| Mensaje | Qué significa | Qué hacer |
|---|---|---|
| ¡Buen provecho! | Registro aceptado | Tomar el ticket |
| Ya cuenta con un registro para este turno | Solo se permite un registro por turno al día | Nada: no se imprime otro ticket |
| Acceso denegado · Empleado no registrado | El número no existe | Verificar el número; si es correcto, darlo de alta en **Empleados** |
| Acceso denegado · Empleado inactivo | El empleado está dado de baja | Reactivarlo en **Empleados**, si procede |
| Acceso denegado · Fuera del horario permitido | No hay un turno activo a esta hora | Revisar los horarios en **Ajustes** |
| Sin conexión con el servidor | La tablet no alcanza al servidor | Revisar la red o el servidor; avisar a sistemas |
| Tablet no autorizada | Su token fue revocado | Vincularla de nuevo (ver [Dispositivos](#dispositivos)) |

La barra superior muestra el turno activo y el estado de la conexión y de la impresora.

### Registro de un visitante

1. Teclea el **número de visitante**. Por defecto es `9999`; se cambia en **Ajustes**.
2. Un **administrador** captura su **clave (PIN)** y, si quiere, el nombre o la empresa del visitante.
3. El ticket sale marcado como **VISITANTE** y en los reportes aparece quién lo autorizó.

Tras 5 claves incorrectas seguidas, el registro de visitantes se bloquea 60 segundos en esa tablet.

### Si el ticket no sale

- Revisa papel, tapa y cable de la impresora. El indicador de impresora de la barra superior muestra el problema.
- El registro **sí quedó guardado**. Desde el panel web, en **Registros**, se puede **reimprimir**. La reimpresión sale marcada como «*** REIMPRESIÓN ***».

### Configuración de la tablet (solo administradores)

Presiona **Ctrl+Shift+A** e identifícate con usuario y contraseña de administrador. Desde ahí:

- Captura la dirección del servidor y el token del dispositivo.
- Elige la impresora y el modo de impresión: **Driver de Windows** en producción, **PDF** solo para pruebas.
- Imprime un **ticket de prueba**.
- **Cierra la aplicación** para mantenimiento.

---

## 2. Panel de administración (web)

Abre en Edge o Chrome la dirección `http://SERVIDOR:8080`; sistemas te dará la IP. La sesión se cierra sola tras **15 minutos sin actividad**.

En tu primer acceso, o después de que te restablezcan la contraseña, el sistema pide cambiarla. Los administradores también definen su PIN.

### Roles

| Sección | Administrador | Consulta |
|---|:---:|:---:|
| Dashboard, Registros, Reportes y exportar a Excel | ✔ | ✔ |
| Reimprimir tickets | ✔ | — |
| Empleados, Administradores, Dispositivos, Ajustes | ✔ | — |
| Autorizar visitantes en la tablet (PIN) | ✔ | — |

### Dashboard

Muestra los totales del día por turno (desayuno, comida, cena y visitantes), los últimos registros en tiempo real y el estado de cada tablet y su impresora.

### Empleados

- **Buscar:** por número o nombre. Se puede filtrar por departamento y estatus.
- **Nuevo empleado / Editar:** el número se valida al momento (no puede repetirse ni ser el de visitante).
- **Dar de baja / Reactivar:**
  - Un empleado dado de baja no puede registrarse.
  - Su historial se conserva.
  - Nunca se borran empleados.
- **Importar:** carga una lista en **.xlsx** o **.csv** con las columnas *Número*, *Nombre* y *Departamento*.
  1. Primero se muestra una vista previa que dice qué filas son nuevas, cuáles se actualizan, cuáles quedan sin cambios y cuáles tienen errores.
  2. Nada se guarda hasta confirmar.
  3. La importación no reactiva empleados dados de baja.

### Registros

Lista de registros con filtros de fecha, turno, tipo (empleado o visitante) y departamento. Desde aquí se **reimprime** un ticket en la tablet que lo registró. El estado de la reimpresión se actualiza solo: Pendiente → Reimpreso, o Error con el motivo.

### Reportes

- **Por fecha:** totales diarios por turno, incluidos los días sin registros.
- **Por empleado:** detalle de cada registro.
- **Exportar a Excel:** genera un libro con tres hojas: *Resumen*, *Por fecha* y *Por empleado*. Respeta los filtros elegidos y está listo para imprimir en tamaño carta.

### Administradores

Usuarios que entran al panel.

- **Nuevo usuario:**
  - Nombre, usuario, rol y una contraseña temporal. El botón **Generar** propone una.
  - El usuario deberá cambiar la contraseña al entrar.
  - Los administradores necesitan además un PIN de 4 a 6 dígitos, distinto al de los demás.
- **Editar:** cambia el nombre, el rol o el PIN. Al pasar un administrador a *Consulta* se elimina su PIN.
- **Contraseña:** asigna una contraseña temporal y cierra las sesiones abiertas de ese usuario.
- **Desactivar / Reactivar:** un usuario desactivado no puede entrar ni autorizar visitantes.

Reglas:

- Nadie puede desactivarse a sí mismo, cambiar su propio rol ni restablecer su propia contraseña (que lo haga otro administrador).
- Siempre debe quedar al menos un administrador activo.

### Dispositivos

Las tablets vinculadas al servidor.

- **Nueva tablet:**
  1. Ponle un nombre y copia el **token**. Solo se muestra una vez.
  2. Captúralo en la tablet con Ctrl+Shift+A.
- **Estado:**
  - «Conectada» si la tablet reportó en los últimos 30 segundos.
  - El estado de la impresora lo informa la propia tablet.
- **Revocar:**
  - La tablet deja de funcionar de inmediato. No se puede deshacer.
  - Para volver a usarla, da de alta una tablet nueva y captura el token nuevo.

### Ajustes

- **Generales:** título del ticket y del reporte, pie del ticket y número de visitante.
- **Horarios de turno:**
  - Inicio y fin de Desayuno, Comida y Cena. Cada turno se puede deshabilitar.
  - Los horarios no pueden traslaparse y debe quedar al menos un turno habilitado.
  - Las tablets aplican los cambios de inmediato.
- **Respaldo de la base de datos:** el botón **Descargar respaldo** genera un archivo `comedor_respaldo_AAAA-MM-DD_HHMM.dump` con toda la información: empleados, registros, usuarios y ajustes. Guárdalo fuera del servidor.

Todas las altas, cambios, bajas, exportaciones y respaldos quedan en la bitácora del sistema, con usuario, fecha e IP.

---

## Restaurar un respaldo

> **Solo personal de sistemas.** Restaurar **reemplaza toda la información actual** por la del respaldo. Lo registrado después de la fecha del respaldo se pierde. Por diseño, esta operación no está en el panel web.

Necesitas el archivo `.dump` y acceso al servidor con PostgreSQL. Los comandos son para PowerShell en el servidor; ajusta la versión de PostgreSQL en la ruta si es distinta.

1. **Respalda lo actual**, por si hay que volver atrás. Desde el panel, **Ajustes › Descargar respaldo**, o con:

   ```powershell
   & "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -Fc --no-owner -U comedor -h localhost -d comedor -f C:\Respaldos\antes_de_restaurar.dump
   ```

2. **Detén el servidor del comedor:** Programador de tareas › «Servidor comedor» › **Finalizar**. Las tablets mostrarán «Sin conexión» mientras tanto.

3. **Revisa el archivo.** Debe listar el contenido sin errores:

   ```powershell
   & "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" -l C:\Respaldos\comedor_respaldo_2026-12-03_1319.dump
   ```

4. **Recrea la base vacía** como usuario `postgres`. Te pedirá su contraseña:

   ```powershell
   & "C:\Program Files\PostgreSQL\19\bin\psql.exe" -U postgres -h localhost -c "DROP DATABASE IF EXISTS comedor WITH (FORCE);"
   & "C:\Program Files\PostgreSQL\19\bin\psql.exe" -U postgres -h localhost -c "CREATE DATABASE comedor OWNER comedor ENCODING 'UTF8' TEMPLATE template0;"
   ```

5. **Restaura** como el usuario `comedor`, para que las tablas queden a su nombre:

   ```powershell
   & "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" -U comedor -h localhost -d comedor --no-owner --exit-on-error C:\Respaldos\comedor_respaldo_2026-12-03_1319.dump
   ```

   Si termina sin mensajes de error, la restauración fue completa.

6. **Aplica migraciones**, por si el respaldo es de una versión anterior del sistema:

   ```powershell
   cd C:\comedor\server
   .venv\Scripts\python -m alembic upgrade head
   ```

7. **Inicia el servidor:** Programador de tareas › «Servidor comedor» › **Ejecutar**.

8. **Verifica:**
   - Entra al panel y revisa en **Registros** que estén los datos de la fecha del respaldo.
   - Revisa en **Dispositivos** que las tablets vuelvan a «Conectada».
   - Las tablets dadas de alta **después** del respaldo ya no existen: hay que darlas de alta otra vez y capturar su token nuevo.
   - Lo mismo aplica a los usuarios: los creados después del respaldo no existen, y las contraseñas vuelven a ser las de esa fecha.

Si algo falla a medio camino, repite los pasos 4 y 5 con el archivo `antes_de_restaurar.dump` del paso 1 para volver al estado anterior.
