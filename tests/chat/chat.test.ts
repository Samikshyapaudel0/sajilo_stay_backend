import request from 'supertest';
import app from '../../src/app';
import mongoose from 'mongoose';
import { PropertyModel } from '../../src/models/property.model';
import { UserModel } from '../../src/models/user.model';
import jwt from 'jsonwebtoken';
import { SECRET_KEY } from '../../src/configs/constant';

// Mock GeminiService to prevent external API calls and inspect context
jest.mock('../../src/services/gemini.service', () => {
  return {
    GeminiService: jest.fn().mockImplementation(() => {
      return {
        generateResponse: jest.fn().mockImplementation(async (prompt: string, context?: string, systemPrompt?: string) => {
          return `MOCKED_GEMINI_REPLY: [Context: ${context || 'none'}] [Prompt: ${prompt}]`;
        })
      };
    })
  };
});

describe('Chatbot Property Handling Integration Tests', () => {
  let hostId: string;
  let userToken: string;

  beforeAll(async () => {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sajilo_test';
    await mongoose.connect(mongoUri);
    await PropertyModel.deleteMany({});
    await UserModel.deleteMany({});
  });

  afterAll(async () => {
    await PropertyModel.deleteMany({});
    await UserModel.deleteMany({});
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await PropertyModel.deleteMany({});
    await UserModel.deleteMany({});

    // Create a host/user
    const hostUser = await UserModel.create({
      firstName: 'Host',
      lastName: 'User',
      email: 'host@example.com',
      username: 'hostuser',
      password: 'password123',
      phoneNumber: '1234567890',
      gender: 'male',
      role: 'host',
    });
    hostId = hostUser._id.toString();
    userToken = jwt.sign(
      { id: hostId, email: hostUser.email, role: 'host' },
      SECRET_KEY,
      { expiresIn: '1h' }
    );

    // Create seed properties
    await PropertyModel.create([
      {
        title: 'Kathmandu Apartment',
        description: 'A beautiful luxury apartment in Kathmandu with wifi',
        location: 'Kathmandu',
        pricePerNight: 150,
        category: 'apartment',
        amenities: ['wifi', 'parking'],
        status: 'available',
        hostId: hostId,
      },
      {
        title: 'Pokhara House',
        description: 'A quiet family house in Pokhara with pool and wifi',
        location: 'Pokhara',
        pricePerNight: 250,
        category: 'house',
        amenities: ['wifi', 'pool', 'gym'],
        status: 'available',
        hostId: hostId,
      },
      {
        title: 'Kathmandu Villa',
        description: 'Exclusive villa in Kathmandu with pool, gym, and wifi',
        location: 'Kathmandu',
        pricePerNight: 500,
        category: 'villa',
        amenities: ['wifi', 'pool', 'gym', 'parking'],
        status: 'available',
        hostId: hostId,
      },
      {
        title: 'Unavailable House',
        description: 'Booked house in Kathmandu',
        location: 'Kathmandu',
        pricePerNight: 180,
        category: 'house',
        amenities: ['wifi'],
        status: 'booked',
        hostId: hostId,
      }
    ]);
  });

  test('How many properties are there - should return count of available properties', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'How many properties are there?' })
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.reply).toBe('Total number of available properties: 3');
  });

  test('How many apartments in Kathmandu - should return count of matching available properties', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'How many apartments in Kathmandu?' })
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.reply).toBe('Total number of available properties: 1');
  });

  test('Suggest me some properties - should return all available properties in context', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'Suggest me some properties' })
      .expect(200);

    expect(response.body.success).toBe(true);
    const reply = response.body.data.reply;
    expect(reply).toContain('Kathmandu Apartment');
    expect(reply).toContain('Pokhara House');
    expect(reply).toContain('Kathmandu Villa');
    expect(reply).not.toContain('Unavailable House');
  });

  test('Suggest properties in Pokhara - location filter should work', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'Suggest properties in Pokhara' })
      .expect(200);

    expect(response.body.success).toBe(true);
    const reply = response.body.data.reply;
    expect(reply).toContain('Pokhara House');
    expect(reply).not.toContain('Kathmandu Apartment');
    expect(reply).not.toContain('Kathmandu Villa');
  });

  test('Suggest properties under 200 - price filter should work', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'Suggest properties under 200' })
      .expect(200);

    expect(response.body.success).toBe(true);
    const reply = response.body.data.reply;
    expect(reply).toContain('Kathmandu Apartment');
    expect(reply).not.toContain('Pokhara House');
    expect(reply).not.toContain('Kathmandu Villa');
  });

  test('Suggest properties with pool and gym - amenities filter should work', async () => {
    const response = await request(app)
      .post('/api/v1/chat/chat')
      .send({ message: 'Suggest properties with pool and gym' })
      .expect(200);

    expect(response.body.success).toBe(true);
    const reply = response.body.data.reply;
    expect(reply).toContain('Pokhara House');
    expect(reply).toContain('Kathmandu Villa');
    expect(reply).not.toContain('Kathmandu Apartment');
  });
});
