
import { Server } from "socket.io";

const io = new Server({
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

const onlineUsers = new Map();

io.on("connection", (socket) => {
  console.log(`User connected: ${socket.id}`);

  socket.on("newUser", (userId) => {
    if (!userId || typeof userId !== "string") return;

    onlineUsers.set(userId, socket.id);

    console.log(`User online: ${userId}`);
  });

  socket.on("sendMessage", ({ receiverId, data }) => {
    if (!receiverId || !data) return;

    const receiverSocketId = onlineUsers.get(receiverId);

    if (!receiverSocketId) {
      socket.emit("messageError", {
        message: "Receiver is offline",
      });
      return;
    }

    io.to(receiverSocketId).emit("getMessage", data);
  });

  socket.on("disconnect", () => {
    for (const [userId, socketId] of onlineUsers.entries()) {
      if (socketId === socket.id) {
        onlineUsers.delete(userId);
      }
    }

    console.log(`User disconnected: ${socket.id}`);
  });
});

io.listen(4000);

console.log("Socket.IO server running on port 4000");
