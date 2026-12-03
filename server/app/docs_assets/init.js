// Arranque de Swagger UI en archivo propio: la CSP no permite scripts en línea.
window.ui = SwaggerUIBundle({
  url: '/api/openapi.json',
  dom_id: '#swagger-ui',
  deepLinking: true,
  persistAuthorization: true,
  presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
  layout: 'BaseLayout',
  // Las mutaciones de la API web exigen X-Requested-With; la cookie de sesión viaja sola (mismo origen).
  requestInterceptor: (req) => {
    req.headers['X-Requested-With'] = 'XMLHttpRequest'
    return req
  }
})
