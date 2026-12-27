import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { expect } from 'vitest';
import { Membership, User } from '../models/identity.js';

export function uniqueTag(prefix = 't') {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export async function registerOrg(app, prefix = 'org', name = 'Owner') {
  const tag = uniqueTag(prefix);
  const res = await request(app).post('/api/v1/auth/register').send({
    email: `${tag}@opspilot.dev`,
    password: 'StrongPassword123!',
    name,
    orgName: `Org ${tag}`,
  });
  expect(res.status, `register failed for ${tag}: ${JSON.stringify(res.body)}`).toBe(201);
  return {
    token: res.body.accessToken,
    orgId: res.body.organization.id,
    userId: res.body.user.id,
    email: `${tag}@opspilot.dev`,
    res,
  };
}

export async function createMemberToken(app, orgId, role, prefix = role) {
  const tag = uniqueTag(prefix);
  const email = `${tag}@opspilot.dev`;
  const user = await User.create({
    email,
    name: `${role} user`,
    passwordHash: await bcrypt.hash('StrongPassword123!', 8),
  });
  await Membership.create({ orgId, userId: user._id, role, status: 'active' });
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'StrongPassword123!' });
  expect(login.status, `login failed for ${email}: ${JSON.stringify(login.body)}`).toBe(200);
  return { token: login.body.accessToken, userId: String(user._id), email };
}
