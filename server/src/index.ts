import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server as SocketIOServer } from "socket.io";
import { health } from "./controllers/healthController.js";
import { registerEditorSocket } from "./sockets/editorSocket.js";

const PORT = Number(process.env.PORT) || 4000;
const MONGODB_URI = process.env.MONGODB_URI;
const CLIENT_ORIGIN =
  process.env.CLIENT_ORIGIN?.split(",").map((s) => s.trim()) ?? [
    "http://localhost:5173",
  ];

if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI. Copy server/.env.example to server/.env");
  process.exit(1);
}

const app = express();
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", health);

const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"],
    credentials: true,
  },
  maxHttpBufferSize: 10e6,
});

registerEditorSocket(io);

async function main(): Promise<void> {
  await mongoose.connect(MONGODB_URI as string);
  console.log("MongoDB connected");

  server.listen(PORT, () => {
    console.log(`HTTP + Socket.IO listening on http://localhost:${PORT}`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
