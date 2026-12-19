// Test environment: never real services. Load before any app module.
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-session-secret';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.SUPABASE_STORAGE_BUCKET = 'attachments';
process.env.EMAIL_TRANSPORT = 'memory';
process.env.RESEND_API_KEY = 're_test_dummy';
process.env.EMAIL_FROM = 'test@example.test';
process.env.APP_URL = 'http://localhost:3000';
delete process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY;
delete process.env.MONGO_URI;
