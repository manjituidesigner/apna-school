function notFoundHandler(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, next) {
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      message: 'Validation failed',
      errors: err.issues?.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      message: 'A record with this unique value already exists',
    });
  }

  const status = err.status || 500;
  const message = err.message || 'Internal server error';
  if (status >= 500) {
    console.error(err);
  }
  return res.status(status).json({ message });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
