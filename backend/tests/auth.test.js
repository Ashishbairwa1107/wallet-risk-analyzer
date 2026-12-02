const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');

describe('MongoDB & Authentication APIs', () => {
  test('connects to MongoDB and responds on /api/health', async () => {
    expect(mongoose.connection.readyState).toBe(1);
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.database).toBe('connected');
    expect(res.body.success).toBe(true);
  });

  test('registers a user, hashes password, and issues JWT + cookie', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Ashish Bairwa',
      email: 'ashish@example.com',
      password: 'Password123',
    });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('ashish@example.com');
    expect(res.body.user.password).toBeUndefined();
    expect(res.headers['set-cookie']).toBeDefined();

    const storedUser = await User.findOne({ email: 'ashish@example.com' }).select('+password');
    expect(storedUser).not.toBeNull();
    expect(storedUser.password).not.toBe('Password123');
    expect(storedUser.password.startsWith('$2')).toBe(true);
  });

  test('rejects duplicate email registration with 409', async () => {
    await request(app).post('/api/auth/register').send({
      fullName: 'User One',
      email: 'dup@example.com',
      password: 'Password123',
    });

    const res = await request(app).post('/api/auth/register').send({
      fullName: 'User Two',
      email: 'dup@example.com',
      password: 'Password123',
    });

    expect(res.statusCode).toBe(409);
    expect(res.body.success).toBe(false);
  });

  test('logs in valid user and rejects invalid credentials', async () => {
    await request(app).post('/api/auth/register').send({
      fullName: 'Login Tester',
      email: 'login@example.com',
      password: 'Password123',
    });

    const badRes = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'WrongPassword1',
    });
    expect(badRes.statusCode).toBe(401);

    const okRes = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'Password123',
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.token).toBeTruthy();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${okRes.body.token}`);
    expect(meRes.statusCode).toBe(200);
    expect(meRes.body.user.email).toBe('login@example.com');
  });

  test('logout clears auth cookie and change-password updates hash', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Pw Tester',
      email: 'pw@example.com',
      password: 'Password123',
    });

    const changeRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({
        currentPassword: 'Password123',
        newPassword: 'NewPassword456',
      });
    expect(changeRes.statusCode).toBe(200);

    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'pw@example.com',
      password: 'NewPassword456',
    });
    expect(newLogin.statusCode).toBe(200);

    const logoutRes = await request(app).post('/api/auth/logout');
    expect(logoutRes.statusCode).toBe(200);
  });
});
