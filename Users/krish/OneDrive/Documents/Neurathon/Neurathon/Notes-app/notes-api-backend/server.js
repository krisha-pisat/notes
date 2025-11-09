// Notes API Backend server.js (Running on Port 5000)

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const noteRoutes = require('./routes/noteRoutes');
const axios = require('axios');

// Import Schema 
const NoteSchema = require('./models/Note').schema; 

// --- 1. INITIALIZE EXPRESS APPLICATION ---
const app = express(); // <--- CRITICAL: DEFINES THE 'APP' VARIABLE
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGO_URI; 
// EAMS Base URL - defaults to http://localhost:5001 if not set in environment
const EAMS_BASE_URL = process.env.EAMS_BASE_URL || 'http://localhost:5001'; 


// Define the allowed origins for CORS
const allowedOrigins = [
    'http://localhost:5174', // Notes App Frontend
    'http://127.0.0.1:5174',
    'http://localhost:5173', 
    'http://127.0.0.1:5173',
    'http://localhost:3000', // EAMS Dashboard
    'http://127.0.0.1:3000'
];

// --- 2. DEFINE MIDDLEWARES ---

// Apply CORS globally (MUST BE THE FIRST middleware)
app.use(cors({
    origin: allowedOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true
}));

// Apply body parser middleware
app.use(express.json());

// --- AUDIT LOGGING MIDDLEWARE: Track all API actions and send to EAMS ---
// This middleware captures all requests/responses and sends audit logs to EAMS
app.use((req, res, next) => {
    // Only log requests to the Notes API endpoints (/api/notes/*)
    // This prevents logging of frontend refresh requests, health checks, etc.
    if (!req.path.startsWith('/api/notes')) {
        return next(); // Skip audit logging for non-API requests
    }

    // Skip audit logging for certain paths
    const excludedPaths = ['/health', '/favicon.ico'];
    if (excludedPaths.some(path => req.path.startsWith(path))) {
        return next();
    }

    const startTime = Date.now();
    
    // Get client IP address
    const getClientIP = (req) => {
        return req.headers['x-forwarded-for']?.split(',')[0] ||
               req.headers['x-real-ip'] ||
               req.connection?.remoteAddress ||
               req.socket?.remoteAddress ||
               req.ip ||
               'unknown';
    };

    // Generate or get session ID
    const getSessionId = (req) => {
        return req.cookies?.sessionId || 
               req.headers['x-session-id'] || 
               `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    };

    const clientIP = getClientIP(req);
    const sessionId = getSessionId(req);

    // Helper function to send audit log to EAMS
    const sendAuditLog = async (statusCode, responseTime) => {
        if (!EAMS_BASE_URL) {
            return; // Skip if EAMS not configured
        }

        try {
            // Sanitize request body (remove sensitive data if any)
            const sanitizeBody = (body) => {
                if (!body || typeof body !== 'object') return body;
                const sanitized = { ...body };
                // Remove sensitive fields if needed
                if (sanitized.password) sanitized.password = '[REDACTED]';
                if (sanitized.token) sanitized.token = '[REDACTED]';
                return sanitized;
            };

            const auditPayload = {
                method: req.method,
                endpoint: req.originalUrl || req.path,
                statusCode: statusCode || 200,
                ipAddress: clientIP,
                sessionId: sessionId,
                userAgent: req.get('user-agent') || 'unknown',
                userId: null, // Can be set if you have user authentication
                requestBody: req.method !== 'GET' ? sanitizeBody(req.body) : null,
                responseTime: responseTime,
                projectId: 'notes-app',
                metadata: {
                    query: req.query || {},
                    protocol: req.protocol,
                    host: req.get('host')
                }
            };

            const eamsAuditUrl = `${EAMS_BASE_URL}/api/audit`;
            await axios.post(eamsAuditUrl, auditPayload, {
                timeout: 3000, // 3 second timeout
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            console.log(`[AUDIT] Logged ${req.method} ${req.originalUrl} - Status: ${statusCode || 200} - Time: ${responseTime}ms`);
        } catch (err) {
            // Don't fail the request if audit logging fails
            if (err.response) {
                console.error(`[AUDIT ERROR] EAMS responded with status ${err.response.status}:`, err.response.data);
            } else if (err.code === 'ECONNREFUSED') {
                console.error(`[AUDIT ERROR] EAMS backend unreachable at ${EAMS_BASE_URL}`);
            } else {
                console.error(`[AUDIT ERROR] Failed to send audit log to EAMS:`, err.message);
            }
        }
    };

    // Use the 'finish' event to log when response is fully sent (avoids duplicates)
    res.once('finish', () => {
        const responseTime = Date.now() - startTime;
        const statusCode = res.statusCode || 200;
        
        // Send audit log asynchronously (don't block)
        setImmediate(() => {
            sendAuditLog(statusCode, responseTime).catch(() => {
                // Error already handled in sendAuditLog
            });
        });
    });

    next();
});


// --- 3. DB CONNECT AND SERVER START (The Final Fix) ---
mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('Database Connected: form (Notes Data Only)');
    
    // START SERVER LISTENING ONLY AFTER DB CONNECTION IS SUCCESSFUL
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
      console.log(`[EAMS] Error Management System configured: ${EAMS_BASE_URL}`);
      console.log(`[EAMS] Errors will be forwarded to: ${EAMS_BASE_URL}/api/logs`);
      console.log(`[EAMS] Audit logs will be forwarded to: ${EAMS_BASE_URL}/api/audit`);
    }); 
    
  })
  .catch(err => {
    console.error('Database Connection Error - CRITICAL:', err.message);
    process.exit(1);
  });

// --- 4. Instantiate Models & Define Routes ---
const Note = mongoose.model('Note', NoteSchema); 

// Routes
app.use('/api/notes', noteRoutes({ Note })); 

// Fallback for any unhandled routes (404 Not Found)
app.use((req, res, next) => {
  const err = new Error(`The resource at ${req.originalUrl} was not found.`);
  err.statusCode = 404;
  next(err);
});


// --- 5. Global Error Handler: FORWARDING ERRORS TO EAMS ---
// This MUST be the last app.use() block
app.use(async (err, req, res, next) => {
    const status = err.statusCode || 500;
    
    const reqBody = req.body || {};
    const reqQuery = req.query || {}; 

    // 1. Build Payload
    // Map status codes to appropriate severity levels
    let severity = 'medium';
    if (status >= 500) {
        severity = 'critical'; // Server errors are critical
    } else if (status >= 400) {
        severity = 'high'; // Client errors are high priority
    }
    
    const serviceName = 'notes-api-form'; 
    const message = err.message || 'Unknown Server Error';
    
    // Map status codes to error types
    const errorType = status === 404 ? 'server' : 
                      status === 400 ? 'browser' : 
                      status >= 500 ? 'server' : 
                      'server';

    // Build the full URL for the error log
    const protocol = req.protocol;
    const host = req.get('host');
    const fullUrl = `${protocol}://${host}${req.originalUrl}`;

    const logPayload = {
        service: serviceName, 
        severity: severity,
        message: message,
        stackTrace: err.stack, 
        errorType: errorType,
        url: fullUrl, // Full URL as expected by EAMS
        userAgent: req.get('user-agent'), // User agent if available
        metadata: {
            method: req.method,
            path: req.originalUrl,
            status: status,
            ...(Object.keys(reqBody).length > 0 && { body: reqBody }),
            ...(Object.keys(reqQuery).length > 0 && { query: reqQuery }),
        }
    };

    // 2. Send the error log to the EAMS ingestion API
    // Only attempt to send if EAMS_BASE_URL is configured
    if (EAMS_BASE_URL) {
        try {
            const eamsUrl = `${EAMS_BASE_URL}/api/logs`;
            console.log(`[EAMS] Attempting to send error log to: ${eamsUrl}`);
            
            const response = await axios.post(eamsUrl, logPayload, {
                timeout: 5000, // 5 second timeout
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            console.log(`[EAMS REPORT SUCCESS] Error logged successfully. Status: ${response.status}`);
            console.log(`[EAMS] Response:`, response.data);
        } catch (remoteErr) {
            if (remoteErr.response) {
                // EAMS server responded but with an error status
                console.error(`[EAMS LOG REJECTED] EAMS responded with status ${remoteErr.response.status}.`);
                console.error(`[EAMS] Error data:`, JSON.stringify(remoteErr.response.data, null, 2));
            } else if (remoteErr.code === 'ECONNREFUSED') {
                console.error(`[CRITICAL NETWORK ERROR] EAMS BACKEND UNREACHABLE at ${EAMS_BASE_URL}`);
                console.error(`[EAMS] Connection refused - Is the EAMS server running on port 5001?`);
            } else if (remoteErr.code === 'ENOTFOUND') {
                console.error(`[CRITICAL NETWORK ERROR] EAMS BACKEND URL NOT FOUND: ${EAMS_BASE_URL}`);
                console.error(`[EAMS] Check if EAMS_BASE_URL is correct in your .env file`);
            } else if (remoteErr.code === 'ETIMEDOUT') {
                console.error(`[EAMS TIMEOUT] Request to EAMS backend timed out after 5 seconds`);
            } else {
                console.error(`[EAMS ERROR] Failed to send error log to EAMS:`, remoteErr.message);
                console.error(`[EAMS] Error code:`, remoteErr.code);
            }
            // Don't fail the request to the client even if EAMS logging fails
        }
    } else {
        console.warn(`[EAMS WARNING] EAMS_BASE_URL is not configured. Error log not sent to EAMS.`);
    }
    
    // 3. Send the error response back to the client
    res.status(status).json({
        error: message,
        status: status,
        timestamp: new Date().toISOString()
    });
});
// The final app.listen() call is correctly inside the .then() block