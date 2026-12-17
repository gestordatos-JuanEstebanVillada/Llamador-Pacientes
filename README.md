# Digiturno / Llamador — despliegue en producción

Aplicación **React (Vite)** + **FastAPI** para gestión de llamador, digiturno, pantallas y administración.

- **Dominio objetivo:** [https://digiturno.laliga.org.co](https://digiturno.laliga.org.co)
- **API y WebSockets:** rutas relativas `/api` y `/ws` (mismo origen; nginx hace proxy al backend).
- **TLS:** lo termina **Traefik** ya instalado en el servidor (este repositorio no modifica la configuración global de Traefik).

## Arquitectura Docker

```
Internet → Traefik (SSL) → frontend (nginx:80)
                                ↓ red digiturno-internal
                           backend (uvicorn:3914) → Oracle
```

| Componente | Redes | Puertos publicados |
|------------|--------|-------------------|
| `frontend` | `digiturno-internal`, `traefik-public` | ninguno (solo vía Traefik) |
| `backend` | `digiturno-internal` | ninguno |

## Requisitos previos en el servidor

1. Docker Engine y Docker Compose plugin.
2. Red Docker de Traefik **ya existente** (nombre habitual `traefik`; confirmar con `docker network ls`).
3. Certificados / entrypoint TLS configurados en Traefik (p. ej. `websecure`).
4. Conectividad desde el contenedor **backend** hacia Oracle (`SCSE_DB_*`).
5. Esquema Oracle Digiturno aplicado una vez: `backend/sql/digiturno_oracle_schema.sql` (DDL manual, fuera del despliegue Docker).

## Configuración antes del primer despliegue

### 1. Variables del backend

```bash
cp backend/env.example backend/.env
# Editar backend/.env con credenciales Oracle, JWT_SECRET, etc.
```

Producción recomendada:

```env
CORS_ORIGINS=https://digiturno.laliga.org.co
JWT_SECRET=<secreto-largo-aleatorio>
```

### 2. Variables de Compose (Traefik / dominio)

```bash
cp compose.env.example .env
```

Ajustar en `.env` en la raíz:

| Variable | Descripción |
|----------|-------------|
| `APP_DOMAIN` | `digiturno.laliga.org.co` |
| `TRAEFIK_NETWORK` | Nombre exacto de la red Docker de Traefik |
| `TRAEFIK_ENTRYPOINT` | Entrypoint HTTPS (ej. `websecure`) |
| `TRAEFIK_CERT_RESOLVER` | Solo si Traefik usa certresolver; ver nota abajo |

**Certificados:** si Traefik ya asocia el certificado al dominio por configuración estática/file, no hace falta `certresolver`. Si usa ACME, añada en `docker-compose.traefik.yml` la etiqueta `traefik.http.routers.digiturno.tls.certresolver` y defina `TRAEFIK_CERT_RESOLVER` en `.env`.

### 3. Red Traefik (obligatorio antes del overlay)

`CORS_ORIGINS` va en **`backend/.env`**, no en el `.env` de la raíz. El `.env` de la raíz solo controla Docker/Traefik (`TRAEFIK_NETWORK`, `APP_DOMAIN`, etc.).

Descubrir el nombre de la red donde está Traefik:

```bash
docker ps --format "table {{.Names}}\t{{.Image}}" | grep -i traefik
# Sustituya TRAEFIK por el nombre de su contenedor:
docker inspect <nombre_contenedor_traefik> --format "{{range \$k,\$v := .NetworkSettings.Networks}}{{\$k}}{{\"\\n\"}}{{end}}"
```

Copie uno de esos nombres a `.env`:

```env
TRAEFIK_NETWORK=traefik-public
```

Esa red **ya debe existir** (`docker network ls`). No invente `traefik` si en el servidor se llama distinto.

### Error: `network traefik declared as external, but could not be found`

1. Ejecute `docker network ls` y use el nombre real en `TRAEFIK_NETWORK`.
2. Levante el stack con el overlay Traefik (no basta con `docker compose up` si antes fallaba la red).
3. **No** cree una red vacía llamada `traefik` salvo que también conecte ahí el contenedor de Traefik:
   ```bash
   docker network connect <TRAEFIK_NETWORK> <contenedor_traefik>
   ```

## Despliegue inicial

Desde la raíz del repositorio en el servidor:

```bash
docker compose -f docker-compose.yml -f docker-compose.traefik.yml build --no-cache
docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d
```

Verificar:

```bash
docker compose ps
docker compose logs -f --tail=100
```

Comprobaciones HTTP (en el servidor o vía dominio):

```bash
curl -fsS https://digiturno.laliga.org.co/api/health
# {"status":"ok"}

curl -I https://digiturno.laliga.org.co/
```

### Error 404 en `https://digiturno.laliga.org.co/`

Un **404 de Traefik** (“page not found”) significa que **HTTPS llega a Traefik pero ningún router coincide** (no suele ser nginx ni la SPA).

1. **Confirmar que levantó con el overlay Traefik** (si no, el contenedor no tiene etiquetas):
   ```bash
   docker inspect digiturno-frontend --format '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{"\n"}}{{end}}' | grep traefik
   ```
   Debe aparecer `traefik.enable=true` y `traefik.http.routers.llamador-digiturno.rule=Host(\`digiturno.laliga.org.co\`)` (o su dominio).

2. **`.env` de la raíz ≠ `backend/.env`**  
   En la raíz solo: `TRAEFIK_NETWORK`, `APP_DOMAIN`, entrypoints.  
   `APP_DOMAIN` debe ser **`digiturno.laliga.org.co`**, no `https://digiturno.laliga.org.co`.

3. **Entrypoint HTTPS** (nombre en la config estática de Traefik):
   ```bash
   docker logs <contenedor_traefik> 2>&1 | tail -50
   ```
   Si no usa `websecure`, ajuste `TRAEFIK_ENTRYPOINT` en `.env` y recree el frontend:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --force-recreate frontend
   ```

4. **Misma red que Traefik**:
   ```bash
   docker network inspect "$TRAEFIK_NETWORK" --format '{{range .Containers}}{{.Name}} {{end}}'
   ```
   Deben figurar **traefik** y **digiturno-frontend**.

5. **Probar nginx sin Traefik** (solo en el servidor):
   ```bash
   docker run --rm --network "$TRAEFIK_NETWORK" curlimages/curl:8.5.0 -sI "http://digiturno-frontend/"
   ```
   Si aquí responde **200** pero el dominio público da 404, el fallo es **solo enrutamiento Traefik** (regla Host, entrypoint u otro router con más prioridad).

WebSocket (desde el navegador): pantallas `/pantalla/view`, facturación y admin deben conectar a `wss://digiturno.laliga.org.co/ws/...` (mismo host que la SPA).

## Actualización (nueva versión)

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.traefik.yml build
docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d
docker compose ps
```

## Prueba local con Docker (sin Traefik)

Sin red externa (puertos 8527 / 3914):

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

- Frontend: [http://localhost:8527](http://localhost:8527)  
- Salud API vía nginx: [http://localhost:8527/api/health](http://localhost:8527/api/health)

Las etiquetas Traefik en local no afectan si no hay router escuchando esa red.

## Desarrollo sin Docker

Ver `prender-servidor.txt` (Vite `:5173` + uvicorn `:3914` con proxy `/api` y `/ws`).

## Volúmenes y datos locales del backend

- Volumen `digiturno-backend-data` → `/app/data` (p. ej. `pantalla_video_config.json`).
- Backup periódico del volumen si se personalizan videos de pantalla.

```bash
docker volume inspect digiturno_digiturno-backend-data
```

## Diagnóstico

| Síntoma | Comando / acción |
|--------|------------------|
| Contenedor unhealthy | `docker compose ps` y `docker inspect digiturno-backend --format '{{json .State.Health}}'` |
| Error Oracle | `docker compose logs backend` — revisar VPN/firewall y `SCSE_DB_*` |
| 502 / API caída | `docker compose exec frontend curl -fsS http://backend:3914/api/health` |
| WS no conecta | Traefik debe permitir Upgrade; nginx ya proxy `/ws/` con `Connection: upgrade` |
| CORS en navegador | `CORS_ORIGINS` debe incluir `https://digiturno.laliga.org.co` |
| Pantalla en blanco | `docker compose logs frontend`; revisar build `npm run build` |

Logs en vivo:

```bash
docker compose logs -f backend
docker compose logs -f frontend
```

Entrar al contenedor:

```bash
docker compose exec backend sh
docker compose exec frontend sh
```

## Seguridad (resumen)

- Sin publicación de puertos de `backend` ni `frontend` en compose de producción.
- `backend/.env` y `.env` **no** deben subirse a git.
- Usuario no root en imagen backend (`appuser`).
- `security_opt: no-new-privileges` en servicios.
- Uvicorn con `--proxy-headers` detrás de nginx/Traefik.
- Mantener **1 worker** Uvicorn (`UVICORN_WORKERS=1`) por estado WebSocket en memoria (escalar horizontalmente requiere diseño adicional).

## Pendiente de confirmar en el servidor (checklist)

- [ ] Nombre exacto de la red Docker de Traefik (`TRAEFIK_NETWORK`).
- [ ] Entrypoint HTTPS (`TRAEFIK_ENTRYPOINT`, p. ej. `websecure`).
- [ ] ¿Certificado por file/config estática o `certresolver`? → ajustar labels en `docker-compose.yml`.
- [ ] IP/hostname Oracle alcanzable **desde dentro** del contenedor backend.
- [ ] Registro DNS `digiturno.laliga.org.co` apuntando al host donde corre Traefik.
- [ ] `JWT_SECRET` y contraseñas Oracle provisionados de forma segura (secret manager / `.env` con permisos `600`).
- [ ] Firewall: solo Traefik (80/443) expuesto al exterior.

## Estructura de archivos de despliegue

| Archivo | Uso |
|---------|-----|
| `docker-compose.yml` | Stack producción (Traefik + red interna) |
| `docker-compose.local.yml` | Override con puertos 8527/3914 |
| `compose.env.example` | Plantilla `.env` raíz |
| `backend/env.example` | Plantilla `backend/.env` |
| `frontend/Dockerfile` | Build multietapa + nginx |
| `frontend/nginx.conf` | SPA + proxy `/api` y `/ws` |
| `backend/Dockerfile` | FastAPI + uvicorn + healthcheck |