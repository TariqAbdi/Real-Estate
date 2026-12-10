
import { Server } from "socket.io";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const PORT = Number(process.env.PORT) || 4000;

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("Invalid PORT configuration");
}

// --------------------------------------------------
// Socket.IO Server
// --------------------------------------------------

const io = new Server({
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// userId -> Set of socket IDs
const onlineUsers = new Map();

// --------------------------------------------------
// Connection Handler
// --------------------------------------------------

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // ----------------------------------------------
  // Register User
  // ----------------------------------------------

  socket.on("newUser", (userId) => {
    if (
      typeof userId !== "string" ||
      !userId.trim()
    ) {
      socket.emit("socketError", {
        message: "Invalid user ID",
      });
      return;
    }

    const normalizedUserId = userId.trim();

    // Prevent changing identity on an existing socket.
    if (
      socket.data.userId &&
      socket.data.userId !== normalizedUserId
    ) {
      socket.emit("socketError", {
        message: "Socket user is already registered",
      });
      return;
    }

    const userSockets =
      onlineUsers.get(normalizedUserId) || new Set();

    userSockets.add(socket.id);

    onlineUsers.set(normalizedUserId, userSockets);

    socket.data.userId = normalizedUserId;

    socket.join(`user:${normalizedUserId}`);

    console.log(`User online: ${normalizedUserId}`);
  });

  // ----------------------------------------------
  // Send Message
  // ----------------------------------------------

  socket.on("sendMessage", (payload = {}) => {
    const { receiverId, data } = payload;

    if (!socket.data.userId) {
      socket.emit("messageError", {
        message: "Register your socket connection first",
      });
      return;
    }

    if (
      typeof receiverId !== "string" ||
      !receiverId.trim() ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      socket.emit("messageError", {
        message: "Invalid message payload",
      });
      return;
    }

    const normalizedReceiverId = receiverId.trim();

    const receiverSockets =
      onlineUsers.get(normalizedReceiverId);

    if (!receiverSockets || receiverSockets.size === 0) {
      socket.emit("messageError", {
        message: "Receiver is offline",
      });
      return;
    }

    io.to(`user:${normalizedReceiverId}`).emit(
      "getMessage",
      data
    );
  });

  // ----------------------------------------------
  // Disconnect
  // ----------------------------------------------

  socket.on("disconnect", (reason) => {
    const userId = socket.data.userId;

    if (!userId) {
      console.log(`Socket disconnected: ${socket.id}`);
      return;
    }

    const userSockets = onlineUsers.get(userId);

    if (userSockets) {
      userSockets.delete(socket.id);

      if (userSockets.size === 0) {
        onlineUsers.delete(userId);
      }
    }

    console.log(
      `User disconnected: ${userId} | Reason: ${reason}`
    );
  });

  // ----------------------------------------------
  // Socket Error
  // ----------------------------------------------

  socket.on("error", (error) => {
    console.error(
      `Socket error (${socket.id}):`,
      error.message
    );
  });
});

// --------------------------------------------------
// Start Server
// --------------------------------------------------

io.listen(PORT);

console.log(`Socket.IO server running on port ${PORT}`);

// Register engine error handler AFTER listen initializes it.
io.engine.on("connection_error", (error) => {
  console.error("Socket connection error:", {
    code: error.code,
    message: error.message,
    context: error.context,
  });
});

// --------------------------------------------------
// Graceful Shutdown
// --------------------------------------------------

const shutdown = (signal) => {
  console.log(`${signal} received. Closing Socket.IO server...`);

  io.close(() => {
    console.log("Socket.IO server closed.");
    process.exit(0);
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
