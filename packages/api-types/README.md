Tipos TS generados desde el OpenAPI del servidor. `pnpm gen:api` (raíz) exporta
`openapi.json` desde FastAPI y corre openapi-typescript. Tanto `openapi.json`
como `src/schema.d.ts` se versionan para que admin/ y kiosk/ compilen sin levantar el servidor.
