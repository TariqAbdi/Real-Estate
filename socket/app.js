
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import cookie from "cookie";
import { PrismaClient } from "@prisma/client";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const PORT = Number(process.env.PORT) || 4000;

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

const JWT_SECRET_KEY = process.env.JWT_SECRET_KEY;

if (!JWT_SECRET_KEY || JWT_SECRET_KEY.length < 32) {
  throw new Error(
    "JWT_SECRET_KEY must be configured and at least 32 characters"
  );
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("Invalid PORT configuration");
}

// --------------------------------------------------
// Prisma
// --------------------------------------------------

const prisma = new PrismaClient();

// --------------------------------------------------
// Socket.IO
// --------------------------------------------------

const io = new Server({
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true,
  },
  maxHttpBufferSize: 1e6,
});

// userId -> Set of socket IDs
const onlineUsers = new Map();

// --------------------------------------------------
// JWT Authentication Middleware
// --------------------------------------------------

io.use((socket, next) => {
  try {
    const cookies = cookie.parse(
      socket.handshake.headers.cookie || ""
    );

    const token =
      socket.handshake.auth?.token || cookies.token;

    if (!token) {
      return next(new Error("Authentication required"));
    }

    const decoded = jwt.verify(token, JWT_SECRET_KEY);

    if (
      !decoded ||
      typeof decoded !== "object" ||
      typeof decoded.id !== "string"
    ) {
      return next(new Error("Invalid authentication token"));
    }

    socket.data.userId = decoded.id;

    next();
  } catch (error) {
    console.error("Socket authentication failed:", error.message);
    next(new Error("Unauthorized"));
  }
});

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const addOnlineUser = (userId, socketId) => {
  const sockets = onlineUsers.get(userId) || new Set();

  sockets.add(socketId);
  onlineUsers.set(userId, sockets);
};

const removeOnlineUser = (userId, socketId) => {
  const sockets = onlineUsers.get(userId);

  if (!sockets) return;

  sockets.delete(socketId);

  if (sockets.size === 0) {
    onlineUsers.delete(userId);
  }
};

// --------------------------------------------------
// Connection Handler
// --------------------------------------------------

io.on("connection", async (socket) => {
  const userId = socket.data.userId;

  try {
    // Verify that the authenticated user exists.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      socket.disconnect(true);
      return;
    }

    // Register authenticated user.
    addOnlineUser(userId, socket.id);

    socket.join(`user:${userId}`);

    console.log(`Authenticated user connected: ${userId}`);

  } catch (error) {
    console.error("Socket connection initialization failed:", error);

    socket.disconnect(true);
    return;
  }

  // ------------------------------------------------
  // Send Message
  // ------------------------------------------------

  socket.on("sendMessage", async (payload = {}, callback) => {
    try {
      if (
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload)
      ) {
        throw new Error("Invalid message payload");
      }

      const { chatId, text } = payload;

      if (
        typeof chatId !== "string" ||
        !chatId.trim() ||
        typeof text !== "string" ||
        !text.trim()
      ) {
        throw new Error("Chat ID and message text are required");
      }

      const normalizedChatId = chatId.trim();
      const messageText = text.trim();

      if (messageText.length > 5000) {
        throw new Error("Message exceeds maximum length");
      }

      // Verify chat membership.
      const chat = await prisma.chat.findFirst({
        where: {
          id: normalizedChatId,
          userIDs: { has: userId },
        },
        select: {
          id: true,
          userIDs: true,
        },
      });

      if (!chat) {
        throw new Error("Chat not found or access denied");
      }

      // Save message and update chat atomically.
      const message = await prisma.$transaction(async (tx) => {
        const savedMessage = await tx.message.create({
          data: {
            text: messageText,
            userId,
            chatId: chat.id,
          },
        });

        await tx.chat.update({
          where: { id: chat.id },
          data: {
            lastMessage: messageText,
          },
        });

        return savedMessage;
      });

      const messagePayload = {
        ...message,
        chatId: chat.id,
      };

      // Deliver only after successful persistence.
      io.to(`user:${chat.userIDs.join(",")}`)
        .emit("getMessage", messagePayload);

      // Acknowledge sender.
      if (typeof callback === "function") {
        callback({
          success: true,
          message: messagePayload,
        });
      }

    } catch (error) {
      console.error("Send message failed:", error.message);

      if (typeof callback === "function") {
        callback({
          success: false,
          message: error.message,
        });
      } else {
        socket.emit("messageError", {
          message: error.message,
        });
      }
    }
  });

  // ------------------------------------------------
  // Socket Errors
  // ------------------------------------------------

  socket.on("error", (error) => {
    console.error(
      `Socket error (${socket.id}):`,
      error.message
    );
  });

  // ------------------------------------------------
  // Disconnect
  // ------------------------------------------------

  socket.on("disconnect", (reason) => {
    removeOnlineUser(userId, socket.id);

    console.log(
      `User disconnected: ${userId} | Reason: ${reason}`
    );
  });
});

// --------------------------------------------------
// Start Server
// --------------------------------------------------

io.listen(PORT);

console.log(`Socket.IO server running on port ${PORT}`);

// --------------------------------------------------
// Engine Errors
// --------------------------------------------------

io.engine.on("connection_error", (error) => {
  console.error("Socket connection error:", {
    code: error.code,
    message: error.message,
  });
});

// --------------------------------------------------
// Graceful Shutdown
// --------------------------------------------------

let shuttingDown = false;

const shutdown = async (signal) => {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log(`${signal} received. Shutting down...`);

  io.close(async () => {
    try {
      await prisma.$disconnect();
      console.log("Prisma disconnected.");
      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error);
      process.exit(1);
    }
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
