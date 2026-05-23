const { CognitoJwtVerifier } = require('aws-jwt-verify');
const { error } = require('./response');

let verifier;

function getVerifier() {
  if (!verifier) {
    verifier = CognitoJwtVerifier.create({
      userPoolId: process.env.COGNITO_USER_POOL_ID,
      tokenUse: 'id',
      clientId: null,
    });
  }
  return verifier;
}

const ROLE_HIERARCHY = { agent: 1, supervisor: 2, manager: 3, admin: 4 };

const GROUP_TO_ROLE = {
  kk_agents_dev: 'agent',
  kk_supervisors_dev: 'supervisor',
  kk_managers_dev: 'manager',
  kk_admins_dev: 'admin',
  kk_agents_prod: 'agent',
  kk_supervisors_prod: 'supervisor',
  kk_managers_prod: 'manager',
  kk_admins_prod: 'admin',
};

async function authenticate(event) {
  const authHeader = event.headers?.Authorization || event.headers?.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) return { err: error(event, 'Unauthorized', 401) };

  try {
    const payload = await getVerifier().verify(token);
    const groups = payload['cognito:groups'] || [];

    let role = null;
    let highestLevel = 0;
    for (const group of groups) {
      const r = GROUP_TO_ROLE[group];
      if (r && ROLE_HIERARCHY[r] > highestLevel) {
        highestLevel = ROLE_HIERARCHY[r];
        role = r;
      }
    }

    if (!role) return { err: error(event, 'Forbidden: no role assigned', 403) };

    return { user: { email: payload.email, role, sub: payload.sub } };
  } catch {
    return { err: error(event, 'Unauthorized: invalid token', 401) };
  }
}

function requireRole(minRole) {
  return async function (event) {
    const { user, err } = await authenticate(event);
    if (err) return { err };

    if (ROLE_HIERARCHY[user.role] < ROLE_HIERARCHY[minRole]) {
      return { err: error(event, `Forbidden: requires ${minRole} or higher`, 403) };
    }

    return { user };
  };
}

module.exports = { authenticate, requireRole };
