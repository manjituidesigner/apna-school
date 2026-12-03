export const swaggerDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Apna-School Multi-Tenant SaaS API',
    version: '1.0.0',
    description:
      'Enterprise multi-tenant School Management SaaS API with dynamic RBAC, white-label school branding, and module subscriptions.',
  },
  servers: [
    { url: '/api/v1', description: 'Versioned API v1' },
  ],
  paths: {
    '/health': {
      get: {
        summary: 'API & Database Health Check',
        tags: ['System'],
        responses: {
          '200': { description: 'Service and PostgreSQL are healthy' },
          '503': { description: 'Database disconnected' },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Sign in with email or phone',
        tags: ['Auth'],
        responses: { '200': { description: 'JWT token and user profile' } },
      },
    },
    '/schools': {
      get: {
        summary: 'List all schools (Platform Super Admin)',
        tags: ['Schools'],
        responses: { '200': { description: 'List of schools' } },
      },
    },
    '/schools/theme': {
      get: {
        summary: 'Get school brand theme by code',
        tags: ['Branding'],
        responses: { '200': { description: 'School theme config' } },
      },
      patch: {
        summary: 'Update school brand theme colors',
        tags: ['Branding'],
        responses: { '200': { description: 'Updated theme config' } },
      },
    },
    '/roles': {
      get: {
        summary: 'List custom roles for current school',
        tags: ['Roles'],
        responses: { '200': { description: 'School roles and permissions catalog' } },
      },
    },
    '/users': {
      get: {
        summary: 'List users in current school tenant',
        tags: ['Users'],
        responses: { '200': { description: 'Tenant-scoped users list' } },
      },
    },
  },
};
