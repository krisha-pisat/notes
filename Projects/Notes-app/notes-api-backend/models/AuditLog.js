const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
  method: { type: String, required: true },
  url: { type: String, required: true }, 
  statusCode: { type: Number, required: true },
  message: { type: String, required: true },
  details: { type: mongoose.Schema.Types.Mixed }, 
  timestamp: { type: Date, default: Date.now },
});

// Explicitly use the 'audit_logs' collection in the 'form' database
module.exports = mongoose.model('AuditLog', AuditLogSchema, 'audit_logs');