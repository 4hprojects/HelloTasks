require('dotenv').config();

// config/supabase.js creates its client at require time and throws without these.
const REQUIRED_ENV = ['MONGO_URI', 'SESSION_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
const REQUIRED_IN_PRODUCTION = ['SUPABASE_STORAGE_BUCKET', 'RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL'];
const missing = [
  ...REQUIRED_ENV,
  ...(process.env.APP_ENV === 'production' ? REQUIRED_IN_PRODUCTION : [])
].filter(k => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const crypto = require('crypto');
const express = require('express');
const morgan = require('morgan');
const helmet = require('helmet');
const expressLayouts = require('express-ejs-layouts');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const path = require('path');
const connectDB = require('./config/db');
const { sanitizeInput } = require('./middleware/sanitizeInput');
const { attachUser } = require('./middleware/authMiddleware');
const { startDueDateReminder } = require('./jobs/dueDateReminder');
const { startWeeklyReport } = require('./jobs/weeklyReport');
const { generateToken, verifyCsrf } = require('./utils/csrf');
const { forwardedProto } = require('./middleware/forwardedProto');
const { errorHandler } = require('./middleware/errorHandler');

process.on('unhandledRejection', err => {
  console.error('[unhandledRejection]', err && err.stack ? err.stack : err);
});

const app = express();
const PORT = process.env.PORT || 3000;

function buildCspDirectives() {
  const turnstile = 'https://challenges.cloudflare.com';
  let supabaseOrigin = null;
  try { supabaseOrigin = new URL(process.env.SUPABASE_URL).origin; } catch { /* validated at boot */ }
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`, turnstile],
    // Inline style attributes are used widely in views; scripts stay nonce-only.
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:', ...(supabaseOrigin ? [supabaseOrigin] : [])],
    fontSrc: ["'self'", 'data:'],
    connectSrc: ["'self'", turnstile],
    frameSrc: [turnstile],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    upgradeInsecureRequests: process.env.APP_ENV === 'production' ? [] : null
  };
}

// View helpers for values printed raw with <%- %>.
const { escapeHtml, jsonForScript } = require('./utils/escapeHtml');
app.locals.escapeHtml = escapeHtml;
app.locals.jsonForScript = jsonForScript;

// Cloudflare -> Nginx -> container: trust both hops so req.ip is the visitor.
app.set('trust proxy', Number(process.env.TRUST_PROXY || 2));

app.use((req, res, next) => {
  req.id = crypto.randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', req.id);
  // Per-request nonce for inline <script nonce="<%= cspNonce %>"> blocks.
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
});

app.use(helmet({ contentSecurityPolicy: { directives: buildCspDirectives() } }));

morgan.token('id', req => req.id);
// Upload forms carry the CSRF token in the query string; keep it out of logs.
morgan.token('url', req => (req.originalUrl || req.url).replace(/([?&]_csrf=)[^&]*/g, '$1[redacted]'));
const morganFormat = process.env.APP_ENV === 'production'
  ? ':id :remote-addr - :remote-user [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] ":referrer" ":user-agent"'
  : ':id :method :url :status :response-time ms';
app.use(morgan(morganFormat));

app.use(forwardedProto());

connectDB();
startDueDateReminder();
startWeeklyReport();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/main');

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(sanitizeInput);

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGO_URI }),
  cookie: {
    maxAge: 1000 * 60 * 60 * 24 * 7,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.APP_ENV === 'production'
  }
}));

app.use(attachUser);
app.use(verifyCsrf);

app.use((req, res, next) => {
  res.locals.flash = req.session.flash || {};
  delete req.session.flash;
  res.locals.currentPath = req.path;
  res.locals.turnstileSiteKey = process.env.CLOUDFLARE_TURNSTILE_SITE_KEY || '';
  res.locals.csrfToken = generateToken(req);
  next();
});

app.get('/', (req, res) => {
  if (req.user) return res.redirect('/dashboard');
  res.redirect('/login');
});

app.use('/qr', require('./routes/qrRoutes'));
app.use('/', require('./routes/authRoutes'));
app.use('/dashboard', require('./routes/dashboardRoutes'));
app.use('/notifications', require('./routes/notificationRoutes'));
app.use('/users', require('./routes/userRoutes'));
app.use('/admin', require('./routes/adminRoutes'));
app.use('/tasks', require('./routes/allTasksRoutes'));
app.use('/projects', require('./routes/projectRoutes'));
app.use('/projects/:projectId/tasks', require('./routes/taskRoutes'));

app.use((req, res) => {
  res.status(404).render('errors/404', { title: '404 Not Found' });
});

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`HelloTasks running on http://localhost:${PORT}`);
});
