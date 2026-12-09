// backend/src/middleware/asyncHandler.js
// Forwards rejected promises from async route handlers to Express error middleware.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export default asyncHandler;
