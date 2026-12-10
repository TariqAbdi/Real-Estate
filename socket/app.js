
import { Server } from "socket.io";

const PORT = Number(process.env.PORT) || 4000;

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

const io = new Server({
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Track connected sockets for each user.
const onlineUsers = new Map();

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Register user.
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
    const userSockets =
      onlineUsers.get(normalizedUserId) || new Set();

    userSockets.add(socket.id);
    onlineUsers.set(normalizedUserId, userSockets);

    socket.data.userId = normalizedUserId;
    socket.join(`user:${normalizedUserId}`);

    console.log(`User online: ${normalizedUserId}`);
  });

  // Send message to receiver.
  socket.on("sendMessage", ({ receiverId, data } = {}) => {
    if (
      typeof receiverId !== "string" ||
      !receiverId.trim() ||
      !data
    ) {
      socket.emit("messageError", {
        message: "Invalid message payload",
      });
      return;
    }

    const normalizedReceiverId = receiverId.trim();
    const receiverSockets = onlineUsers.get(normalizedReceiverId);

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

  // Handle disconnection.
  socket.on("disconnect", () => {
    const userId = socket.data.userId;

    if (userId) {
      const userSockets = onlineUsers.get(userId);

      if (userSockets) {
        userSockets.delete(socket.id);

        if (userSockets.size === 0) {
          onlineUsers.delete(userId);
        }
      }

      console.log(`User disconnected: ${userId}`);
    }
  });
});

// Handle server errors.
io.engine.on("connection_error", (error) => {
  console.error("Socket connection error:", error.message);
});

// Start server.
io.listen(PORT);

console.log(`Socket.IO server running on port ${PORT}`);
