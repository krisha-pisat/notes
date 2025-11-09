const express = require('express');
const router = express.Router();
const http = require('http'); // Required for looking up HTTP status messages

// Export a function that accepts the Note model from server.js
module.exports = ({ Note }) => { 

  // Middleware to find a Note by ID, handle 404, and handle invalid IDs (400)
  const getNote = async (req, res, next) => {
    const { id } = req.params;

    // Check for invalid MongoDB ID format (e.g., short, non-hex string)
    if (!id.match(/^[0-9a-fA-F]{24}$/)) {
      const err = new Error('Invalid Note ID format.');
      err.statusCode = 400;
      return next(err); // Triggers the global error handler
    }

    try {
      const note = await Note.findById(id);
      if (!note) {
        // 404 Not Found if ID is valid format but document doesn't exist
        const err = new Error('Note not found.');
        err.statusCode = 404;
        return next(err); // Triggers the global error handler
      }
      res.note = note;
      next();
    } catch (err) {
      // 500 Internal Server Error for actual DB errors
      const dbErr = new Error('Server Error during note lookup.');
      dbErr.statusCode = 500;
      return next(dbErr); // Triggers the global error handler
    }
  };


  // Route 1: POST (Create)
  router.post('/', async (req, res, next) => {
    // Check for empty body text (Mongoose validation will also catch this)
    if (!req.body.text) {
        const err = new Error('Note text is required for creation.');
        err.statusCode = 400;
        return next(err);
    }
    
    const note = new Note({
      text: req.body.text,
    });

    try {
      const newNote = await note.save();
      res.status(201).json(newNote); 
    } catch (err) {
      // Catches Mongoose Validation Error (e.g., minlength, required)
      if (err.name === 'ValidationError') {
        const validationErr = new Error(err.message);
        validationErr.statusCode = 400;
        return next(validationErr);
      }
      // Pass other errors (like connection issues) to the global error handler (500)
      next(err); 
    }
  });


  // Route 2: GET All
  router.get('/', async (req, res, next) => {
    try {
      const notes = await Note.find();
      res.json(notes);
    } catch (err) {
      next(err); // Triggers the global error handler
    }
  });


  // Route 3: GET by ID
  router.get('/:id', getNote, (req, res) => {
    res.json(res.note);
  });


  // Route 4: PUT (Update Entire)
  router.put('/:id', getNote, async (req, res, next) => {
    // PUT typically requires all fields; check for missing text
    if (!req.body.text || req.body.text.length === 0) {
      const err = new Error('PUT requires a non-empty text field to replace the note.');
      err.statusCode = 400;
      return next(err);
    }

    try {
      res.note.text = req.body.text;
      const updatedNote = await res.note.save();
      res.json(updatedNote);
    } catch (err) {
      if (err.name === 'ValidationError') {
        const validationErr = new Error(err.message);
        validationErr.statusCode = 400;
        return next(validationErr);
      }
      next(err);
    }
  });


  // Route 5: PATCH (Partial Update)
  router.patch('/:id', getNote, async (req, res, next) => {
    if (req.body.text != null && req.body.text.length > 0) {
      res.note.text = req.body.text;
    } else {
      const err = new Error('PATCH request must provide a non-empty text field for update.');
      err.statusCode = 400;
      return next(err);
    }

    try {
      const updatedNote = await res.note.save();
      res.json(updatedNote);
    } catch (err) {
      if (err.name === 'ValidationError') {
        const validationErr = new Error(err.message);
        validationErr.statusCode = 400;
        return next(validationErr);
      }
      next(err);
    }
  });


  // Route 6: DELETE
  router.delete('/:id', getNote, async (req, res, next) => {
    try {
      await res.note.deleteOne();
      res.status(200).json({ message: 'Note deleted successfully.' }); 
    } catch (err) {
      next(err);
    }
  });


  // Route 7: Explicit Error Trigger (from your frontend dropdown)
  // This route is designed to test your error logging and response handling for ANY status code.
  router.get('/trigger/:statusCode', (req, res, next) => {
    const statusCode = parseInt(req.params.statusCode);

    if (statusCode >= 400 && statusCode < 600) {
      const statusMessage = http.STATUS_CODES[statusCode] || 'Unknown Error';
      
      // Create a custom error object to be caught by the global error handler
      const err = new Error(`Simulated Error: ${statusCode} - ${statusMessage}`);
      err.statusCode = statusCode;
      
      // Use next(err) to send it to the global error handler 
      // which will LOG it and send the response.
      return next(err); 
    } else {
      // Invalid status code requested
      const err = new Error('Invalid status code requested for trigger. Must be 4xx or 5xx.');
      err.statusCode = 400;
      return next(err);
    }
  });

  return router;
};