import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Booking from '../models/Booking.js';
import { env } from '../config/env.js';

let ioInstance = null;

export const getIO = () => ioInstance;

export const initSocket = (httpServer, allowedOrigins = []) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH']
    }
  });

  // Authenticate every Socket.IO handshake using JWT
  ioInstance.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization || '';
      const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const token = socket.handshake.auth?.token || headerToken || socket.handshake.query?.token;

      if (!token) {
        return next(new Error('Unauthorized: JWT token required in socket.handshake.auth.token'));
      }

      const decoded = jwt.verify(token, env.jwtSecret);
      const userId = decoded.userId || decoded.id;
      if (!userId) {
        return next(new Error('Unauthorized: Invalid token payload'));
      }

      const user = await User.findById(userId).select('-password');
      if (!user || !user.isActive) {
        return next(new Error('Unauthorized: Account not found or inactive'));
      }

      socket.userId = user._id.toString();
      socket.userRole = user.role;
      socket.user = user;
      next();
    } catch (error) {
      next(new Error(`Unauthorized: ${error.message}`));
    }
  });

  ioInstance.on('connection', (socket) => {
    const joinedRooms = [`user:${socket.userId}`];
    socket.join(`user:${socket.userId}`);

    if (socket.userRole === 'Provider') {
      socket.join('role:providers');
      joinedRooms.push('role:providers');
    } else if (socket.userRole === 'Admin') {
      socket.join('role:admins');
      joinedRooms.push('role:admins');
    } else if (socket.userRole === 'Customer') {
      socket.join('role:customers');
      joinedRooms.push('role:customers');
    }

    socket.emit('socket:connected', {
      userId: socket.userId,
      role: socket.userRole,
      rooms: joinedRooms,
      connectedAt: new Date().toISOString()
    });

    socket.on('booking:join', async (bookingId, ack) => {
      try {
        const booking = await Booking.findById(bookingId).select('customer providerUser');
        if (!booking) {
          if (typeof ack === 'function') ack({ success: false, message: 'Booking not found' });
          return;
        }
        const isParticipant =
          socket.userRole === 'Admin' ||
          booking.customer.toString() === socket.userId ||
          booking.providerUser.toString() === socket.userId;

        if (!isParticipant) {
          if (typeof ack === 'function') ack({ success: false, message: 'Forbidden' });
          return;
        }
        const room = `booking:${booking._id.toString()}`;
        socket.join(room);
        if (typeof ack === 'function') ack({ success: true, room });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('ping', (cb) => {
      if (typeof cb === 'function') cb({ pong: true, timestamp: Date.now() });
    });
  });

  return ioInstance;
};

export default initSocket;
