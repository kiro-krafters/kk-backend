const ALLOWED_ORIGINS = [
  process.env.PORTAL_ORIGIN,
  process.env.CCP_ORIGIN,
  process.env.ADMIN_ORIGIN,
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://localhost:5174',
  '*'
].filter(Boolean);

function getCorsHeaders(event) {
  const origin = event?.headers?.origin || event?.headers?.Origin || '';
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Content-Type': 'application/json',
  };
}

function success(event, data, statusCode = 200) {
  return {
    statusCode,
    headers: getCorsHeaders(event),
    body: JSON.stringify({ success: true, data }),
  };
}

function error(event, message, statusCode = 500, details = null) {
  return {
    statusCode,
    headers: getCorsHeaders(event),
    body: JSON.stringify({ success: false, error: message, ...(details && { details }) }),
  };
}

module.exports = { success, error };
