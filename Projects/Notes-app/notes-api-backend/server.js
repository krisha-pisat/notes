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
const EAMS_BASE_URL = process.env.EAMS_BASE_URL; 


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


// --- 3. DB CONNECT AND SERVER START (The Final Fix) ---
mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('Database Connected: form (Notes Data Only)');
    
    // START SERVER LISTENING ONLY AFTER DB CONNECTION IS SUCCESSFUL
    app.listen(PORT, () => console.log(`Server is running on port ${PORT}`)); 
    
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
    const severity = status >= 500 ? 'critical' : 'high'; 
    const serviceName = 'notes-api-form'; 
    const message = err.message || 'Unknown Server Error';
    
    const errorType = status === 404 ? 'server' : 
                      status === 400 ? 'browser' : 
                      'server';

    const logPayload = {
        service: serviceName, 
        severity: severity,
        message: message,
        stackTrace: err.stack, 
        errorType: errorType, 
        metadata: {
            method: req.method,
            url: req.originalUrl,
            status: status,
            ...(Object.keys(reqBody).length > 0 && { body: reqBody }),
            ...(Object.keys(reqQuery).length > 0 && { query: reqQuery }),
        }
    };

    // 2. Send the error log to the EAMS ingestion API
    try {
        await axios.post(`${process.env.EAMS_BASE_URL}/api/logs`, logPayload);
        console.log(`[EAMS REPORT SUCCESS] Logged ${errorType} successfully.`);
    } catch (remoteErr) {
        if (remoteErr.response) {
            console.error(`[EAMS LOG REJECTED] EAMS responded with status ${remoteErr.response.status}. Data:`, remoteErr.response.data);
        } else if (remoteErr.code === 'ECONNREFUSED' || remoteErr.code === 'ENOTFOUND') {
            console.error(`[CRITICAL NETWORK ERROR] EAMS BACKEND UNREACHABLE. Code: ${remoteErr.code}`);
        } else {
             console.error('Failed to send error log to EAMS (Unknown Axios Error):', remoteErr.message);
        }
    }
    
    // 3. Send the error response back to the client
    res.status(status).json({
        error: message,
        status: status,
        timestamp: new Date().toISOString()
    });
});
// The final app.listen() call is correctly inside the .then() block