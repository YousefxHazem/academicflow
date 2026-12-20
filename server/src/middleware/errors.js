function notFound(_req, res) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Server error';
  if (err.name === 'ValidationError') status = 400;
  if (err.name === 'CastError') { status = 400; message = 'Invalid id'; }
  if (err.code === 11000) { status = 409; message = 'Duplicate record'; }
  if (err.code === 'LIMIT_FILE_SIZE') { status = 413; message = 'File too large'; }
  if (err.type === 'entity.parse.failed') { status = 400; message = 'The request could not be read'; }
  if (err.type === 'entity.too.large') { status = 413; message = 'The request is too large'; }
  if (status >= 500 && process.env.NODE_ENV !== 'test') console.error(err);
  // Unexpected errors: a plain message for the user, the details stay in the server log.
  if (status === 500 && !err.status) message = 'Something went wrong on the server. Please try again.';
  res.status(status).json({ error: message, details: err.details });
}

module.exports = { notFound, errorHandler };
