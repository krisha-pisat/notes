const mongoose = require('mongoose');

const NoteSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, 'Note text is required.'], 
      trim: true,
      minlength: [1, 'Note cannot be empty.'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// Explicitly use the 'form_test' collection in the 'form' database
module.exports = mongoose.model('Note', NoteSchema, 'form_test');