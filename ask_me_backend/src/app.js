require('./config/env');
const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/adminAuthRoutes');
const adminRoutes = require('./routes/admin/adminRoutes');
const creatorRoutes = require('./routes/creator/creatorRoutes');
const viewerRoutes = require('./routes/viewer/viewerRoutes');
const { notFound, errorHandler } = require('./middlewares/errorMiddleware');

const app = express();

// Enable CORS for frontend clients (http://localhost:3000, 3001, etc.)
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}));

// Payload Limit Config (50mb limit to handle base64 profile images and large JSON payloads)
// Capture rawBody buffer for cryptographic payment webhook signature verification
app.use(express.json({
  limit: '50mb',
  verify: (req, _res, buf) => {
    if (buf && buf.length) {
      req.rawBody = buf.toString('utf8');
    }
  },
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Root Welcome & Health Check Routes
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'AskMe Backend API is live!',
    endpoints: {
      health: '/api/health',
      adminAuth: '/api/adminauth',
      admin: '/api/admin',
      creators: '/api/creators',
      viewers: '/api/viewers',
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'AskMe API root is active',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'AskMe API is running smoothly',
    timestamp: new Date().toISOString(),
  });
});

const path = require('path');
const truecallerRoutes = require('./routes/truecallerRoutes');
const uploadRoutes = require('./routes/uploadRoutes');

const fs = require('fs');
['uploads', 'uploads/profiles', 'uploads/testimonials', 'uploads/documents', 'uploads/general'].forEach(dir => {
  const fullPath = path.join(__dirname, '..', dir);
  if (!fs.existsSync(fullPath)) {
    fs.mkdirSync(fullPath, { recursive: true });
  }
});

// Serve static uploaded files (/uploads/profiles/..., /uploads/documents/..., /uploads/testimonials/...)
// Mutually support both /uploads/testimonials and /uploads/profiles directories
app.use('/uploads/testimonials', express.static(path.join(__dirname, '../uploads/testimonials')));
app.use('/uploads/testimonials', express.static(path.join(__dirname, '../uploads/profiles')));
app.use('/uploads/profiles', express.static(path.join(__dirname, '../uploads/profiles')));
app.use('/uploads/profiles', express.static(path.join(__dirname, '../uploads/testimonials')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Also serve on /api/uploads for reverse proxies or frontend paths configured with /api
app.use('/api/uploads/testimonials', express.static(path.join(__dirname, '../uploads/testimonials')));
app.use('/api/uploads/testimonials', express.static(path.join(__dirname, '../uploads/profiles')));
app.use('/api/uploads/profiles', express.static(path.join(__dirname, '../uploads/profiles')));
app.use('/api/uploads/profiles', express.static(path.join(__dirname, '../uploads/testimonials')));
app.use('/api/uploads', express.static(path.join(__dirname, '../uploads')));

const { getPublicTestimonials } = require('./controllers/creatorTestimonialController');

// Public Landing Page Testimonials API
app.get('/api/public/creator-testimonials', getPublicTestimonials);

const contactRoutes = require('./routes/contactRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const policyRoutes = require('./routes/policyRoutes');
const digilockerKycRoutes = require('./routes/creator/digilockerKycRoutes');

// API Routes
app.use('/api/v1/creator/kyc/digilocker', digilockerKycRoutes);
app.use('/api/public/policies', policyRoutes);
app.use('/api/policies', policyRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/auth/truecaller', truecallerRoutes);
app.use('/api/adminauth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/creators', creatorRoutes);
app.use('/api/viewers', viewerRoutes);
app.use('/api/viewer', viewerRoutes);
app.use('/viewer', viewerRoutes);
app.use('/api/vip', viewerRoutes);

// Error Handling Middlewares
app.use(notFound);
app.use(errorHandler);

module.exports = app;
