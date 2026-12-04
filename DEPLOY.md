# Instalación y despliegue

Guía para el área de sistemas. Para el uso diario y la restauración de respaldos, ver [MANUAL.md](MANUAL.md).

## Cómo está armado

```
┌──────────────── Servidor (PC Windows en la red de la planta) ────────────────┐
│  PostgreSQL 19          ←  base de datos "comedor"                           │
│  Servidor del comedor   ←  Python (FastAPI), puerto 4563                     │
│    • API para las tablets (token por dispositivo)                            │
│    • Panel de administración web (http://SERVIDOR:4563)                      │
└──────────────────────────────────────────────────────────────────────────────┘
        ▲ red local (HTTP)                         ▲ navegador
┌───────┴──────────────┐                    ┌──────┴───────────────┐
│ Tablet del comedor   │                    │ PC de RH / jefatura  │
│ "Comedor Kiosko"     │                    │ (Edge o Chrome)      │
│ + impresora térmica  │                    └──────────────────────┘
└──────────────────────┘
```

- Todo funciona dentro de la red local: ni el servidor ni las tablets se conectan a internet ni envían telemetría.
- Una sola PC hace de servidor. El panel web no se instala: se abre en el navegador.

## Requisitos

| Equipo | Requisito |
|---|---|
| Servidor | Windows 10/11 o Windows Server, 4 GB RAM, IP fija en la red local |
| | [PostgreSQL 19](https://www.postgresql.org/download/windows/) (incluye `pg_dump` y `pg_restore`) |
| | Python 3.12 o más reciente (64 bits), con «Add python.exe to PATH» |
| PC de compilación (puede ser la misma) | Node.js 22.12 o más reciente y pnpm (`corepack enable`) |
| Tablet | Windows 10/11 x64, pantalla táctil de 1366×768 o más, impresora térmica de 80 mm con su driver de Windows |

Los instaladores de PostgreSQL, Python y Node se descargan una vez, en la instalación. El sistema ya instalado no usa internet.

## 1. Base de datos

1. Instala PostgreSQL 19 y anota la contraseña del usuario `postgres`.
2. Abre **SQL Shell (psql)** como `postgres` y crea el usuario y la base. Elige una contraseña propia:

   ```sql
   CREATE ROLE comedor LOGIN PASSWORD 'una-contraseña-segura';
   CREATE DATABASE comedor OWNER comedor ENCODING 'UTF8' TEMPLATE template0;
   ```

3. Si el servidor del comedor corre en la misma PC que PostgreSQL, no hay que abrir el puerto 5432. Así se recomienda.

## 2. Servidor del comedor

Copia la carpeta del proyecto al servidor, por ejemplo en `C:\comedor`. Luego, en PowerShell:

```powershell
cd C:\comedor\server
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\pip install --no-deps -e .
Copy-Item .env.example .env
notepad .env
```

En `.env` ajusta al menos:

| Variable | Valor |
|---|---|
| `ENV` | `production` (desactiva la documentación del API y los datos de prueba) |
| `DATABASE_URL` | `postgresql+psycopg://comedor:LA-CONTRASEÑA@localhost:5432/comedor` |
| `PORT` | `4563` (puerto asignado al comedor), u otro libre |
| `WORKERS` | `2` alcanza para una planta. Cada worker atiende tablets y navegadores. |
| `PG_DUMP_PATH` | Ruta completa a `pg_dump.exe`, p. ej. `C:/Program Files/PostgreSQL/19/bin/pg_dump.exe` |
| `TIME_ZONE` | `America/Mexico_City`, o la zona de la planta |
| `COOKIE_SECURE` | `false` en HTTP de red local. Ponlo en `true` solo si se publica detrás de HTTPS. |

El archivo `.env` contiene la contraseña de la base: no lo compartas ni lo subas al repositorio (ya está en `.gitignore`).

Crea las tablas y los datos iniciales (turnos, ajustes y el usuario `admin`):

```powershell
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python -m app.seed
```

El usuario inicial es **admin**, con contraseña `admin123` y PIN `1234`. El sistema obliga a cambiar ambos en el primer acceso. Hazlo de inmediato.

Para crear otro usuario desde la consola, sin entrar al panel. El usuario puede ser un correo:

```powershell
.venv\Scripts\python -m app.create_admin nombre.apellido@empresa.com "Nombre Apellido"
```

Pide la contraseña temporal y el PIN sin mostrarlos. Con `--rol VIEWER` crea un usuario de consulta, sin PIN. El usuario deberá cambiar la contraseña al entrar.

### Panel web (compilación)

El panel de administración se compila a archivos estáticos que sirve el mismo servidor (`server/app/static`). En la PC que tenga Node, desde la raíz del proyecto:

```powershell
pnpm install
pnpm build:admin
```

Si compilaste en otra PC, copia la carpeta `server\app\static` al servidor.

### Iniciar en producción: `pnpm serve`

Desde la raíz del proyecto:

```powershell
pnpm serve
```

`pnpm serve` hace dos cosas:

1. Compila el panel web.
2. Inicia el servidor en modo producción: sin recarga en caliente y con los workers de `WORKERS`.

Un solo proceso atiende la API de las tablets y el panel, en el puerto `PORT` (**4563**). Al arrancar muestra dónde escucha y avisa si falta el panel compilado o si `ENV` no es `production`.

Abre `http://localhost:4563` y entra con `admin`. Con `Ctrl+C` se detiene.

Si el panel ya está compilado, o el servidor no tiene Node, se puede iniciar solo el servidor. Es lo que hace la tarea programada del siguiente apartado:

```powershell
cd C:\comedor\server
.venv\Scripts\python -m app.serve
```

### Arranque con un lanzador externo (satélite u otro)

Si otro programa arranca el servidor con uvicorn, regístralo así:

| Campo | Valor |
|---|---|
| Carpeta | `server` |
| Puerto | `4563` |
| Punto de entrada | `app.main:app` |
| Intérprete | `server\.venv\Scripts\python.exe` (o autodetectar) |
| Archivo de entorno | `.env` |

No hace falta ninguna variable de entorno extra: el servidor funciona con la configuración por defecto de uvicorn.

Después de cada actualización del código, reinstala las dependencias antes de reiniciar el lanzador:

```powershell
cd C:\comedor\server
.venv\Scripts\pip install -r requirements.txt
```

El lanzador no compila el panel: corre `pnpm build:admin` después de cada actualización.

### Arranque automático (Programador de tareas)

El servidor se inicia con [`server\iniciar_servidor.cmd`](server/iniciar_servidor.cmd), que escribe su bitácora en `server\logs\servidor.log`.

1. Abre **Programador de tareas** › **Crear tarea…**
2. **General:** nombre «Servidor comedor». Marca «Ejecutar tanto si el usuario inició sesión como si no» y «Ejecutar con los privilegios más altos».
3. **Desencadenadores:** «Al iniciar el sistema».
4. **Acciones:** «Iniciar un programa». Programa: `C:\comedor\server\iniciar_servidor.cmd`.
5. **Configuración:** desmarca «Detener la tarea si se ejecuta durante más de…». Marca «Si la tarea no se puede ejecutar, reiniciarla cada 1 minuto».
6. Reinicia la PC y comprueba que `http://localhost:4563/api/health` responde.

### Firewall

Permite las conexiones entrantes al puerto del servidor solo en la red de la planta (PowerShell como administrador):

```powershell
New-NetFirewallRule -DisplayName "Comedor 4563" -Direction Inbound -Protocol TCP -LocalPort 4563 -Profile Domain,Private -Action Allow
```

Desde otra PC, abre `http://IP-DEL-SERVIDOR:4563`.

El puerto 4564 solo lo usa el panel en desarrollo (`pnpm dev:admin`). En producción no se abre.

## 3. Tablet (kiosko)

### Generar el instalador

En la PC de compilación, desde la raíz del proyecto:

```powershell
pnpm install
pnpm dist:kiosk
```

El resultado es `kiosk\release\ComedorKiosko-Setup-<versión>.exe`.

- La primera compilación descarga las herramientas de empaquetado (Electron y NSIS) y las guarda en caché.
- La aplicación instalada no descarga nada.
- El instalador no está firmado digitalmente, así que Windows SmartScreen puede pedir «Más información › Ejecutar de todas formas».

### Instalar y vincular

1. Instala el driver de la impresora térmica.
2. En sus preferencias de Windows, configura papel de 80 mm (rollo) y corte automático.
3. Imprime una página de prueba desde Windows.
4. Ejecuta `ComedorKiosko-Setup-<versión>.exe`. Se instala para todos los usuarios, crea accesos directos y se inicia sola al encender la tablet.
5. En el panel web, ve a **Dispositivos** › **Nueva tablet**, dale un nombre y copia el token. Solo se muestra una vez.
6. En la tablet, presiona **Ctrl+Shift+A**. Captura:
   - la dirección del servidor, p. ej. `192.168.1.10` (si no se indica puerto, la tablet usa el 4563);
   - un usuario y contraseña de **administrador**.
7. En la configuración:
   - Pega el token.
   - Elige la impresora.
   - Elige el modo **Driver de Windows**.
   - Usa **Imprimir ticket de prueba** y luego **Guardar**.
8. En **Dispositivos** la tablet debe aparecer «Conectada», con la impresora «Lista».

Recomendaciones para la tablet:

- Usa una cuenta local de Windows dedicada, con inicio de sesión automático.
- Desactiva la suspensión de pantalla.
- Desactiva las notificaciones.

La aplicación corre a pantalla completa y no se puede cerrar con el teclado. Para salir, entra con **Ctrl+Shift+A** y usa **Cerrar aplicación**.

La configuración de la tablet se guarda en `%APPDATA%\Comedor Kiosko\kiosk-config.json`. El token va cifrado con la cuenta de Windows, así que al cambiar de cuenta hay que volver a capturarlo. Desinstalar o actualizar la aplicación conserva esta configuración.

## 4. Respaldos

- **Desde el panel:** **Ajustes** › **Descargar respaldo** genera un archivo `.dump` completo con `pg_dump`.
- **Automático (recomendado):**
  1. Crea un archivo, por ejemplo `C:\comedor\respaldo_diario.cmd`, con este contenido. La fecha sale de `%DATE%`, que en Windows en español es DD/MM/AAAA:

     ```bat
     @echo off
     "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -Fc --no-owner -U comedor -h localhost -d comedor -f "D:\Respaldos\comedor_%DATE:~6,4%-%DATE:~3,2%-%DATE:~0,2%.dump"
     ```

  2. Programa ese archivo con una tarea diaria en el Programador de tareas.
  3. Para que no pida contraseña, guárdala en `%APPDATA%\postgresql\pgpass.conf` de la cuenta que ejecuta la tarea, con el formato `localhost:5432:comedor:comedor:LA-CONTRASEÑA`.

Guarda copias fuera del servidor: otra PC, un NAS o un disco externo. Para restaurar, sigue [MANUAL.md › Restaurar un respaldo](MANUAL.md#restaurar-un-respaldo).

## 5. Actualizar a una versión nueva

1. Descarga un respaldo (ver arriba).
2. Detén la tarea «Servidor comedor» en el Programador de tareas.
3. Reemplaza el código en `C:\comedor`, conservando `server\.env` y `server\logs`.
4. En `C:\comedor\server`:

   ```powershell
   .venv\Scripts\pip install -r requirements.txt
   .venv\Scripts\pip install --no-deps -e .
   .venv\Scripts\python -m alembic upgrade head
   ```

5. Compila el panel (`pnpm build:admin`) o copia la carpeta `server\app\static` nueva.
6. Inicia de nuevo la tarea.
7. En cada tablet, ejecuta el instalador nuevo. Se actualiza encima y conserva la configuración.

## 6. Desarrollo

```powershell
pnpm install
cd server; python -m venv .venv; .venv\Scripts\pip install -e ".[dev]"; cd ..
pnpm db:migrate
pnpm db:seed           # con ENV=development crea también 30 empleados de prueba (1001–1030)
pnpm dev:server        # API con recarga en caliente + documentación en http://localhost:4563/api/docs
pnpm dev:admin         # panel con recarga en caliente en http://localhost:4564 (reenvía /api al 4563)
pnpm dev:kiosk:windowed
```

| Comando | Qué hace |
|---|---|
| `pnpm serve` | Producción: compila el panel e inicia el servidor (4563) |
| `pnpm typecheck` | Revisión de tipos de todos los paquetes TypeScript |
| `pnpm test` | Pruebas de TypeScript (vitest) y del servidor (pytest) |
| `pnpm gen:api` | Regenera los tipos TypeScript a partir del OpenAPI del servidor |

Las pruebas del servidor necesitan `TEST_DATABASE_URL` en `server/.env`. Esa base se borra y se recrea en cada corrida, y su nombre debe terminar en `_test`. La prueba de respaldo usa `PG_DUMP_PATH`; si no lo encuentra, se omite.

Solución de problemas frecuentes:

| Síntoma | Revisar |
|---|---|
| La tablet dice «Sin conexión» | Que el servidor responda en `http://IP:4563/api/health` desde la tablet, el firewall y la IP fija |
| «Dispositivo no autorizado» en la tablet | Se revocó el token: da de alta otra tablet en **Dispositivos** y captura el token nuevo |
| «No se encuentra la impresora …» | Que el nombre de la impresora en Windows no haya cambiado; elígela de nuevo con Ctrl+Shift+A |
| «No se encontró pg_dump» en Ajustes | `PG_DUMP_PATH` en `server\.env`; luego reinicia el servidor |
| El panel no carga (404) | Falta compilar el panel: `pnpm build:admin` |
