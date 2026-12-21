import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('application root', () => {
  it('describes the API entry points', async () => {
    const response = await request(createApp()).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ name: 'OctoFit API', health: '/health', api: '/api' });
  });
});
